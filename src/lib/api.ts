import type {
  AccountAuditReport,
  AccountTransfer,
  ApplicationFormConfig,
  ApprenticeshipApplication,
  ApprenticeshipFormVoucher,
  FormQuestionSection,
  ApprenticeshipProgramme,
  AttendanceRecord,
  AuditLogEntry,
  BlacklistReasonType,
  BoardMember,
  Branch,
  BulkSmsAudienceGroup,
  BulkSmsCampaign,
  Business,
  BusinessLoan,
  CatalogCategoryDefinition,
  CatalogItem,
  CustomFormQuestion,
  Customer,
  CustomerCreditEntry,
  DailyClosingEntry,
  DailyClosingRecord,
  DefaultStaffLoginInfo,
  Department,
  EmailNotificationLog,
  Employee,
  ExpenseRecord,
  FiscalPeriodClosePreview,
  FiscalPeriodClosingRecord,
  FixedAsset,
  FreeApprenticeshipGrant,
  GlobalSettings,
  HrLetter,
  InsurancePolicy,
  Invoice,
  InvoiceRequest,
  JobApplication,
  JournalEntry,
  LeaveRequest,
  LedgerAccount,
  LetterTemplate,
  MomoDailyBalance,
  MomoJournalEntry,
  MoneyAccount,
  OpeningCashConfirmation,
  PayItem,
  PayePaymentRecord,
  Payment,
  PayrollRun,
  SsnitPaymentRecord,
  PriceSampleList,
  PrintJob,
  PublicInquiry,
  InquiryContactChannel,
  InquiryReplyChannel,
  PurchaseOrder,
  Quotation,
  ResignationRecord,
  RolePermissionConfig,
  SalaryReserveTransfer,
  SavingsDepositRecord,
  SavingsWithdrawalRequest,
  ServiceReview,
  StaffLoan,
  StockCountRecord,
  StockItem,
  Supplier,
  SupplierBill,
  SupplierPayment,
  UserAccount,
  Vacancy,
  WaterDeliveryOrder,
  WaterDistributor,
  WaterFinishedGoodsBalance,
  WaterInventoryTransaction,
  WaterMaintenanceLog,
  WaterProductConfig,
  WaterProductionBatch,
  WaterQualityRecord,
  WaterReturnRecord,
  WaterSettings,
  WhatsAppBroadcastGroupLink,
  WhatsAppGroupContact,
  BusinessWhatsappSettings,
  WhatsappSessionStatus,
  WorkspaceAnnouncementsConfig,
  WorkspaceAnnouncementTone,
} from '../types/ggap';
import type { BlacklistMatch } from './blacklist';

export type SafeUser = Omit<UserAccount, 'passwordHash'>;

export interface PublicUnpaidInvoiceSummary {
  id: string;
  invoiceNumber: string;
  issueDate: string;
  dueDate: string;
  subject?: string;
  total: number;
  paidAmount: number;
  balanceOwed: number;
  status: string;
  isCurrent?: boolean;
  isOpeningBalance?: boolean;
}

export interface PublicSiteData {
  settings: GlobalSettings;
  businesses: Business[];
  branches: Branch[];
  boardMembers: BoardMember[];
  vacancies: Vacancy[];
  apprenticeshipProgrammes: ApprenticeshipProgramme[];
  applicationFormConfigs?: ApplicationFormConfig[];
}

export interface WorkspaceData {
  user: SafeUser;
  settings: GlobalSettings;
  businesses: Business[];
  branches: Branch[];
  departments: Department[];
  customers: Customer[];
  customerCreditEntries?: CustomerCreditEntry[];
  suppliers: Supplier[];
  supplierPayments?: SupplierPayment[];
  items: CatalogItem[];
  catalogCategories?: CatalogCategoryDefinition[];
  quotations: Quotation[];
  priceSamples?: PriceSampleList[];
  invoices: Invoice[];
  invoiceRequests: InvoiceRequest[];
  payments: Payment[];
  printJobs: PrintJob[];
  stockItems: StockItem[];
  stockCounts?: StockCountRecord[];
  dailyClosings?: DailyClosingRecord[];
  openingCashConfirmations?: OpeningCashConfirmation[];
  purchaseOrders: PurchaseOrder[];
  moneyAccounts: MoneyAccount[];
  ledgerAccounts: LedgerAccount[];
  expenses: ExpenseRecord[];
  momoJournal: MomoJournalEntry[];
  journalEntries: JournalEntry[];
  archivedJournalEntries?: JournalEntry[];
  fiscalPeriodClosings?: FiscalPeriodClosingRecord[];
  employees: Employee[];
  payrollRuns: PayrollRun[];
  payePayments?: PayePaymentRecord[];
  ssnitPayments?: SsnitPaymentRecord[];
  payItems?: PayItem[];
  staffLoans?: StaffLoan[];
  savingsWithdrawals?: SavingsWithdrawalRequest[];
  savingsDeposits?: SavingsDepositRecord[];
  savingsBankByBusiness?: Record<string, string>;
  salaryReserveTransfers?: SalaryReserveTransfer[];
  attendanceRecords: AttendanceRecord[];
  leaveRequests: LeaveRequest[];
  hrLetters: HrLetter[];
  resignations: ResignationRecord[];
  serviceReviews: ServiceReview[];
  vacancies: Vacancy[];
  jobApplications: JobApplication[];
  apprenticeshipProgrammes: ApprenticeshipProgramme[];
  apprenticeshipApplications: ApprenticeshipApplication[];
  apprenticeshipVouchers?: ApprenticeshipFormVoucher[];
  freeGrants: FreeApprenticeshipGrant[];
  letterTemplates?: LetterTemplate[];
  customFormQuestions?: CustomFormQuestion[];
  applicationFormConfigs?: ApplicationFormConfig[];
  inquiries: PublicInquiry[];
  momoBalances: MomoDailyBalance[];
  businessLoans: BusinessLoan[];
  insurancePolicies?: InsurancePolicy[];
  assets?: FixedAsset[];
  waterProducts?: WaterProductConfig[];
  waterProductionBatches?: WaterProductionBatch[];
  waterInventoryTransactions?: WaterInventoryTransaction[];
  waterFinishedGoods?: WaterFinishedGoodsBalance[];
  waterQualityRecords?: WaterQualityRecord[];
  waterDistributors?: WaterDistributor[];
  waterDeliveries?: WaterDeliveryOrder[];
  waterReturns?: WaterReturnRecord[];
  waterMaintenanceLogs?: WaterMaintenanceLog[];
  waterSettings?: WaterSettings[];
  auditLogs: AuditLogEntry[];
  bulkSmsCampaigns?: BulkSmsCampaign[];
  emailNotifications?: EmailNotificationLog[];
  emailProviderConfigured?: boolean;
  emailProviderName?: string;
  rolePermissions?: RolePermissionConfig;
  businessRolePermissions?: Record<string, RolePermissionConfig>;
  announcements?: WorkspaceAnnouncementsConfig;
  users: SafeUser[];
  boardMembers: BoardMember[];
}

let memoryToken: string | null = null;

export function getStoredToken(): string | null {
  return memoryToken;
}

export function setStoredToken(token: string | null | undefined): void {
  memoryToken = token || null;
}

const API_BASE_URL = String(
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_API_BASE_URL || ''
)
  .trim()
  .replace(/\/+$/, '');

export class ApiError extends Error {
  status: number;
  blacklistAlert?: BlacklistMatch;

  constructor(message: string, status: number, blacklistAlert?: BlacklistMatch) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.blacklistAlert = blacklistAlert;
  }
}

export function extractBlacklistAlert(err: unknown): BlacklistMatch | null {
  if (err && typeof err === 'object' && 'blacklistAlert' in err) {
    const alert = (err as { blacklistAlert?: BlacklistMatch }).blacklistAlert;
    if (alert && alert.customer) return alert;
  }
  return null;
}

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const token = getStoredToken();
  const fullUrl = API_BASE_URL && url.startsWith('/') ? `${API_BASE_URL}${url}` : url;
  let res: Response;
  try {
    res = await fetch(fullUrl, {
      credentials: 'include',
      ...options,
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'fetch',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options?.headers || {}),
      },
    });
  } catch {
    throw new Error('Could not reach the server. Please check your internet connection and try again.');
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) {
    setStoredToken(null);
  }
  if (!res.ok) {
    const typed = data as { error?: string; blacklistAlert?: BlacklistMatch };
    throw new ApiError(
      typed.error || `Request failed (${res.status})`,
      res.status,
      typed.blacklistAlert
    );
  }
  return data as T;
}

export const api = {
  getPublicSite: () => request<PublicSiteData>('/api/public/site'),
  submitInquiry: (body: {
    name: string;
    phone: string;
    email: string;
    subject: string;
    message: string;
    onWhatsapp?: boolean;
    preferredChannel?: InquiryContactChannel;
  }) =>
    request<PublicInquiry>('/api/public/inquiries', { method: 'POST', body: JSON.stringify(body) }),
  applyVacancy: (vacancyId: string, body: Record<string, unknown>) =>
    request<JobApplication>(`/api/public/vacancies/${encodeURIComponent(vacancyId)}/apply`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  applyApprenticeship: (programmeId: string, body: Record<string, unknown>) =>
    request<ApprenticeshipApplication>(
      `/api/public/apprenticeship/${encodeURIComponent(programmeId)}/apply`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    ),
  initApprenticeshipVoucherPaystack: (
    programmeId: string,
    body: { buyerName: string; buyerPhone: string; buyerEmail?: string; callbackUrl?: string }
  ) =>
    request<{
      authorizationUrl: string;
      accessCode: string;
      reference: string;
      baseAmount: number;
      serviceCharge: number;
      totalCharged: number;
      currency: string;
    }>(`/api/public/apprenticeship/${encodeURIComponent(programmeId)}/voucher/initialize`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  verifyApprenticeshipVoucherPaystack: (programmeId: string, reference: string) =>
    request<{
      verified: boolean;
      emailSent?: boolean;
      smsSent?: boolean;
      smsDetail?: string;
      voucher: {
        serialNumber: string;
        pinCode: string;
        buyerName: string;
        buyerPhone: string;
        buyerEmail: string;
        amount: number;
        currency: string;
        programmeTitle: string;
        paymentReference?: string;
        status: 'unused' | 'used';
      };
    }>(`/api/public/apprenticeship/${encodeURIComponent(programmeId)}/voucher/verify`, {
      method: 'POST',
      body: JSON.stringify({ reference }),
    }),
  validateApprenticeshipVoucher: (programmeId: string, serialNumber: string, pinCode: string) =>
    request<{
      valid: boolean;
      voucher: {
        serialNumber: string;
        buyerName: string;
        buyerPhone: string;
        buyerEmail: string;
        programmeTitle: string;
      };
    }>(`/api/public/apprenticeship/${encodeURIComponent(programmeId)}/voucher/validate`, {
      method: 'POST',
      body: JSON.stringify({ serialNumber, pinCode }),
    }),
  issueApprenticeshipVoucher: (
    programmeId: string,
    body: { buyerName: string; buyerPhone: string; buyerEmail?: string; amount?: number; paymentReference?: string }
  ) =>
    request<{ voucher: ApprenticeshipFormVoucher; emailSent?: boolean; smsSent?: boolean; smsDetail?: string }>(
      `/api/workspace/apprenticeships/${encodeURIComponent(programmeId)}/vouchers`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    ),
  lookupApprenticeship: (code: string) =>
    request<ApprenticeshipApplication>(`/api/public/apprenticeship/lookup/${encodeURIComponent(code)}`),
  getApprenticeshipDocument: (token: string) =>
    request<{ application: ApprenticeshipApplication; programme?: ApprenticeshipProgramme; business?: Business; settings: GlobalSettings }>(
      `/api/public/apprenticeship/application/${encodeURIComponent(token)}`
    ),
  getPublicPrices: (businessId: string) =>
    request<{ business: Business; items: CatalogItem[] }>(`/api/public/prices/${encodeURIComponent(businessId)}`),
  submitInvoiceRequest: (businessId: string, body: Record<string, unknown>) =>
    request<InvoiceRequest>(`/api/public/prices/${encodeURIComponent(businessId)}/request`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  getPublicInvoice: (id: string) =>
    request<{
      invoice: Invoice;
      business: Business;
      payments?: Payment[];
      paystackReady?: boolean;
      acceptPaymentLinks?: boolean;
      totalCustomerDebt?: number;
      unpaidInvoices?: PublicUnpaidInvoiceSummary[];
    }>(`/api/public/invoice/${encodeURIComponent(id)}`),
  payPublicInvoice: (id: string, body: Record<string, unknown>) =>
    request<{
      payment: Payment;
      invoice: Invoice;
      serviceCharge?: number;
      receiptUrl?: string;
      receiptDownloadUrl?: string;
      reviewUrl?: string;
      smsSent?: boolean;
    }>(`/api/public/invoice/${encodeURIComponent(id)}/pay`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  initPublicPaystack: (
    id: string,
    body: { amount?: number; email?: string; callbackUrl?: string; payAllUnpaid?: boolean }
  ) =>
    request<{
      authorizationUrl: string;
      accessCode: string;
      reference: string;
      baseAmount: number;
      serviceCharge: number;
      totalCharged: number;
    }>(`/api/public/invoice/${encodeURIComponent(id)}/paystack/initialize`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  verifyPublicPaystack: (id: string, reference: string) =>
    request<{
      payment: Payment;
      invoice: Invoice;
      verified: boolean;
      settledInvoices?: Array<{ invoiceNumber: string; amountPaid: number; remaining: number }>;
      receiptUrl?: string;
      receiptDownloadUrl?: string;
      reviewUrl?: string;
      smsSent?: boolean;
    }>(
      `/api/public/invoice/${encodeURIComponent(id)}/paystack/verify?reference=${encodeURIComponent(reference)}`
    ),
  getQrPay: (token: string, lookup?: string) =>
    request<{
      mode?: 'invoice' | 'counter';
      invoice?: Invoice;
      openInvoices?: {
        id: string;
        invoiceNumber: string;
        customerName: string;
        issueDate: string;
        dueDate: string;
        total: number;
        paidAmount: number;
        balance: number;
        status: string;
        reviewToken?: string;
      }[];
      business: Business;
      customerPhone?: string;
      payable: boolean;
      paystackReady?: boolean;
      acceptPaymentLinks?: boolean;
    }>(
      `/api/public/qr-pay/${encodeURIComponent(token)}${lookup ? `?lookup=${encodeURIComponent(lookup)}` : ''}`
    ),
  payQr: (token: string, body: Record<string, unknown>) =>
    request<{
      payment: Payment;
      invoice: Invoice;
      serviceCharge?: number;
      receiptUrl?: string;
      receiptDownloadUrl?: string;
      reviewUrl?: string;
      smsSent?: boolean;
    }>(`/api/public/qr-pay/${encodeURIComponent(token)}/pay`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  getPublicReceipt: (id: string) =>
    request<{ payment: Payment; invoice?: Invoice; business?: Business }>(
      `/api/public/receipt/${encodeURIComponent(id)}`
    ),
  getPublicReview: (token: string) =>
    request<{
      businessName: string;
      businessLogoUrl?: string;
      businessPhone?: string;
      businessLocation?: string;
      invoiceNumber: string;
      customerName: string;
      paid?: boolean;
      submitted: boolean;
      review: ServiceReview | null;
    }>(`/api/public/review/${encodeURIComponent(token)}`),
  submitPublicReview: (token: string, body: Record<string, unknown>) =>
    request<ServiceReview>(`/api/public/review/${encodeURIComponent(token)}`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  getPublicPickup: (token: string) =>
    request<{
      job: {
        jobNumber: string;
        title: string;
        customerName: string;
        status: string;
        quantity: number;
        paperSize: string;
        quotedAmount: number;
        pickupSmsSentAt?: string;
        fulfillmentChoice?: 'pickup' | 'delivery';
        fulfillmentChosenAt?: string;
        deliveryLocation?: string;
        deliveryLandmark?: string;
        deliveryPhone?: string;
        deliveryFee?: number;
        riderName?: string;
        riderPhone?: string;
        riderAssignedAt?: string;
        riderSmsSentAt?: string;
        parcelReceivedAt?: string;
        parcelReceivedNote?: string;
        reviewToken?: string;
        reviewAvailable?: boolean;
      };
      business?: Partial<Business>;
    }>(`/api/public/pickup/${encodeURIComponent(token)}`),
  submitPublicPickupChoice: (
    token: string,
    body: {
      choice: 'pickup' | 'delivery';
      deliveryLocation?: string;
      deliveryLandmark?: string;
      deliveryPhone?: string;
    }
  ) =>
    request<{
      ok: boolean;
      job: {
        jobNumber: string;
        title: string;
        customerName: string;
        status: string;
        fulfillmentChoice?: 'pickup' | 'delivery';
        fulfillmentChosenAt?: string;
        deliveryLocation?: string;
        deliveryLandmark?: string;
        deliveryPhone?: string;
        deliveryFee?: number;
        riderName?: string;
        riderPhone?: string;
        riderAssignedAt?: string;
        parcelReceivedAt?: string;
        reviewToken?: string;
        reviewAvailable?: boolean;
      };
    }>(`/api/public/pickup/${encodeURIComponent(token)}/choice`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  confirmPublicParcelReceived: (token: string, note?: string) =>
    request<{
      ok: boolean;
      alreadyReceived?: boolean;
      parcelReceivedAt: string;
      reviewToken?: string;
      reviewAvailable?: boolean;
    }>(`/api/public/pickup/${encodeURIComponent(token)}/received`, {
      method: 'POST',
      body: JSON.stringify({ note: note || '' }),
    }),
  getPublicOffer: (token: string) =>
    request<{ letter: HrLetter; business?: Business }>(`/api/public/offer/${encodeURIComponent(token)}`),
  respondPublicOffer: (
    token: string,
    decision: 'accepted' | 'declined' | 'accepted_with_conditions',
    conditionText?: string
  ) =>
    request<HrLetter>(`/api/public/offer/${encodeURIComponent(token)}/respond`, {
      method: 'POST',
      body: JSON.stringify({
        decision,
        ...(conditionText !== undefined ? { conditionText } : {}),
      }),
    }),
  getPublicQuotation: (id: string) =>
    request<{ quotation: Quotation; business?: Business }>(`/api/public/quotation/${encodeURIComponent(id)}`),
  respondPublicQuotation: (id: string, body: { decision: 'accepted' | 'declined'; note?: string }) =>
    request<{ quotation: Quotation; business?: Business }>(
      `/api/public/quotation/${encodeURIComponent(id)}/respond`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    ),
  getPublicPriceSample: (id: string) =>
    request<{ sample: PriceSampleList; business?: Business }>(
      `/api/public/price-samples/${encodeURIComponent(id)}`
    ),

  getAuthStatus: () =>
    request<{
      signupLocked: boolean;
      smsResetConfigured?: boolean;
      emailResetConfigured?: boolean;
      resetAvailable?: boolean;
    }>('/api/auth/status'),
  getMe: async () => {
    const data = await request<{ user: SafeUser | null; token?: string | null }>('/api/auth/me');
    if (data.token) setStoredToken(data.token);
    if (!data.user) setStoredToken(null);
    return data;
  },
  getSseTicket: () => request<{ ticket: string; expiresInSeconds: number }>('/api/auth/sse-ticket'),
  login: async (email: string, password: string) => {
    const data = await request<{ user: SafeUser; token?: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    if (data.token) setStoredToken(data.token);
    return data;
  },
  signup: async (fullName: string, email: string, password: string) => {
    const data = await request<{ user: SafeUser; token?: string }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ fullName, email, password }),
    });
    if (data.token) setStoredToken(data.token);
    return data;
  },
  googleSignIn: async (email?: string, fullName?: string, password?: string) => {
    const data = await request<{ user: SafeUser; token?: string }>('/api/auth/google', {
      method: 'POST',
      body: JSON.stringify({ email, fullName, password }),
    });
    if (data.token) setStoredToken(data.token);
    return data;
  },
  requestReset: (email: string, phone: string) =>
    request<{
      sent: boolean;
      smsConfigured: boolean;
      emailConfigured?: boolean;
      delivery: 'sms' | 'email' | 'sms_and_email' | 'not_configured';
      resendAfterSeconds: number;
      message: string;
    }>('/api/auth/request-reset', {
      method: 'POST',
      body: JSON.stringify({ email, phone }),
    }),
  confirmReset: (email: string, code: string, password: string) =>
    request<{ ok: boolean; message?: string }>('/api/auth/confirm-reset', {
      method: 'POST',
      body: JSON.stringify({ email, code, password }),
    }),
  logout: async () => {
    try {
      return await request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
    } finally {
      setStoredToken(null);
    }
  },

  getWorkspace: () => request<WorkspaceData>('/api/workspace'),
  updateProfile: async (body: Record<string, unknown>) => {
    const data = await request<{ user: SafeUser; token?: string }>('/api/workspace/profile', {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
    if (data.token) setStoredToken(data.token);
    return data;
  },
  completeOnboarding: async (body: Record<string, unknown>) => {
    const data = await request<{ user: SafeUser; employee: Employee | null; token?: string }>(
      '/api/workspace/onboarding',
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    );
    if (data.token) setStoredToken(data.token);
    return data;
  },
  createBusiness: (body: Record<string, unknown>) =>
    request<Business>('/api/workspace/businesses', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateBusiness: (id: string, body: Record<string, unknown>) =>
    request<Business>(`/api/workspace/businesses/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteBusiness: (id: string, confirmName: string) =>
    request<{ ok: boolean; deletedId: string; deletedName: string; nextBusinessId: string | null }>(
      `/api/workspace/businesses/${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
        body: JSON.stringify({ confirmName }),
      }
    ),
  rotateBusinessQr: (id: string) =>
    request<{ counterQrToken: string; business: Business }>(
      `/api/workspace/businesses/${encodeURIComponent(id)}/rotate-qr`,
      { method: 'POST' }
    ),
  testBusinessSms: (
    id: string,
    body: { phone: string; message?: string; provider?: string; senderId?: string; apiKey?: string }
  ) =>
    request<{
      ok: boolean;
      provider: string;
      senderId: string;
      recipient: string;
      messageId?: string;
      detail: string;
    }>(`/api/workspace/businesses/${encodeURIComponent(id)}/test-sms`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  sendBusinessSms: (
    id: string,
    body: { phone: string; message: string; kind?: string; invoiceId?: string; invoiceIds?: string[] }
  ) =>
    request<{
      ok: boolean;
      provider: string;
      senderId: string;
      recipient: string;
      messageId?: string;
      detail: string;
    }>(`/api/workspace/businesses/${encodeURIComponent(id)}/send-sms`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  sendBulkSms: (
    id: string,
    body: {
      audiences: BulkSmsAudienceGroup[];
      scope?: 'active_business' | 'all_businesses';
      customerPeriod?: 'all' | 'day' | 'week' | 'last_week' | 'month' | 'quarter';
      timezoneOffsetMinutes?: number;
      includeBlacklistedCustomers?: boolean;
      employeeStatuses?: 'active_only' | 'all';
      recipientKeys?: string[];
      message: string;
    }
  ) =>
    request<{
      ok: boolean;
      campaign: BulkSmsCampaign;
      detail: string;
    }>(`/api/workspace/businesses/${encodeURIComponent(id)}/send-bulk-sms`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  resendFailedBulkSms: (campaignId: string, recipientKeys?: string[]) =>
    request<{
      ok: boolean;
      campaign: BulkSmsCampaign;
      retrySent: number;
      retryFailed: number;
      skippedAlreadySent?: number;
      detail: string;
    }>(`/api/workspace/bulk-sms/${encodeURIComponent(campaignId)}/resend-failed`, {
      method: 'POST',
      body: JSON.stringify(recipientKeys && recipientKeys.length > 0 ? { recipientKeys } : {}),
    }),
  getWhatsappSession: (id: string) =>
    request<WhatsappSessionStatus>(
      `/api/workspace/businesses/${encodeURIComponent(id)}/whatsapp-session`
    ),
  connectWhatsappSession: (
    id: string,
    body?: { resetAuth?: boolean; pairPhone?: string }
  ) =>
    request<WhatsappSessionStatus>(
      `/api/workspace/businesses/${encodeURIComponent(id)}/whatsapp-session/connect`,
      {
        method: 'POST',
        body: JSON.stringify(body || {}),
      }
    ),
  disconnectWhatsappSession: (id: string, logout = true) =>
    request<WhatsappSessionStatus>(
      `/api/workspace/businesses/${encodeURIComponent(id)}/whatsapp-session/disconnect`,
      {
        method: 'POST',
        body: JSON.stringify({ logout }),
      }
    ),
  testBusinessWhatsapp: (
    id: string,
    body: {
      phone: string;
      message?: string;
      mode?: 'cloud_api' | 'web_qr';
      phoneNumberId?: string;
      accessToken?: string;
      templateName?: string;
      templateLang?: string;
    }
  ) =>
    request<{
      ok: boolean;
      provider: string;
      recipient: string;
      messageId?: string;
      detail: string;
    }>(`/api/workspace/businesses/${encodeURIComponent(id)}/test-whatsapp`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  createWhatsappBulkCampaign: (
    id: string,
    body: {
      audiences: BulkSmsAudienceGroup[];
      scope?: 'active_business' | 'all_businesses';
      customerPeriod?: 'all' | 'day' | 'week' | 'last_week' | 'month' | 'quarter';
      timezoneOffsetMinutes?: number;
      includeBlacklistedCustomers?: boolean;
      employeeStatuses?: 'active_only' | 'all';
      recipientKeys?: string[];
      message: string;
      dispatchMode?: 'cloud_api' | 'web_qr' | 'broadcast_list';
      templateName?: string;
      templateLang?: string;
      linkedBroadcastName?: string;
      linkedBroadcastUrl?: string;
    }
  ) =>
    request<{
      ok: boolean;
      campaign: BulkSmsCampaign;
      detail: string;
    }>(`/api/workspace/businesses/${encodeURIComponent(id)}/whatsapp-bulk`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  resendFailedWhatsapp: (campaignId: string, recipientKeys?: string[]) =>
    request<{
      ok: boolean;
      campaign: BulkSmsCampaign;
      retrySent: number;
      retryFailed: number;
      skippedAlreadySent?: number;
      detail: string;
    }>(`/api/workspace/bulk-sms/${encodeURIComponent(campaignId)}/resend-whatsapp`, {
      method: 'POST',
      body: JSON.stringify(recipientKeys && recipientKeys.length > 0 ? { recipientKeys } : {}),
    }),
  markBulkRecipientsWhatsappSent: (campaignId: string, recipientKeys: string[]) =>
    request<{
      ok: boolean;
      campaign: BulkSmsCampaign;
      markedCount: number;
      detail: string;
    }>(`/api/workspace/bulk-sms/${encodeURIComponent(campaignId)}/mark-whatsapp-sent`, {
      method: 'POST',
      body: JSON.stringify({ recipientKeys }),
    }),
  saveWhatsappContactGroup: (
    businessId: string,
    body: {
      groupId?: string;
      name: string;
      inviteUrl?: string;
      audienceGroup?: BulkSmsAudienceGroup | 'all';
      notes?: string;
      contacts?: WhatsAppGroupContact[];
    }
  ) =>
    request<{
      ok: boolean;
      group: WhatsAppBroadcastGroupLink;
      whatsappSettings?: BusinessWhatsappSettings;
      detail: string;
    }>(`/api/workspace/businesses/${encodeURIComponent(businessId)}/whatsapp-groups`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  deleteWhatsappContactGroup: (businessId: string, groupId: string) =>
    request<{
      ok: boolean;
      whatsappSettings?: BusinessWhatsappSettings;
    }>(
      `/api/workspace/businesses/${encodeURIComponent(businessId)}/whatsapp-groups/${encodeURIComponent(groupId)}`,
      { method: 'DELETE' }
    ),
  sendDailyDebtorSms: (id: string, body?: { force?: boolean }) =>
    request<{
      ok: boolean;
      date: string;
      sent: number;
      failed: number;
      skippedAlreadySent: number;
      skippedNoPhone: number;
      totalUnpaid: number;
      summary: string;
    }>(`/api/workspace/businesses/${encodeURIComponent(id)}/send-daily-debtor-sms`, {
      method: 'POST',
      body: JSON.stringify(body || {}),
    }),
  updateDebtorSmsSchedule: (
    id: string,
    body: {
      autoDailyDebtorSms: boolean;
      dailyDebtorSmsTime: string;
      debtorSmsScope?: 'all_unpaid' | 'overdue_only';
      dailyDebtorSmsTimezoneOffsetMinutes?: number;
      paymentLinkBaseUrl?: string;
    }
  ) =>
    request<{
      ok: boolean;
      gatewayReady: boolean;
      business: Business;
    }>(`/api/workspace/businesses/${encodeURIComponent(id)}/debtor-sms-schedule`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  getNewYearSmsPreview: (id: string) =>
    request<{
      ok: boolean;
      gatewayReady: boolean;
      period: {
        periodKey: string;
        periodDisplayLabel: string;
        nextPeriodDisplayLabel: string;
        prevYearLabel: string;
        newYearLabel: string;
        isWithinGreetingWindow: boolean;
        daysSincePeriodStart: number;
        daysUntilNextPeriod: number;
      };
      staffCount: number;
      customerCount: number;
      totalCount: number;
      sampleStaffMessage: string;
      sampleCustomerMessage: string;
    }>(`/api/workspace/businesses/${encodeURIComponent(id)}/new-year-sms/preview`),
  sendNewYearGreetingSms: (
    id: string,
    body?: {
      audience?: 'all' | 'staff' | 'customers';
      force?: boolean;
      staffTemplate?: string;
      customerTemplate?: string;
    }
  ) =>
    request<{
      ok: boolean;
      periodKey: string;
      prevYearLabel: string;
      newYearLabel: string;
      audience: 'all' | 'staff' | 'customers';
      staffSent: number;
      staffFailed: number;
      customersSent: number;
      customersFailed: number;
      totalSent: number;
      totalFailed: number;
      skippedAlreadySent: boolean;
      summary: string;
    }>(`/api/workspace/businesses/${encodeURIComponent(id)}/send-new-year-sms`, {
      method: 'POST',
      body: JSON.stringify(body || {}),
    }),
  testBusinessPayment: (
    id: string,
    body: {
      channel: 'paystack' | 'momo_salary';
      paystackSecretKey?: string;
      momoSalaryMerchantNumber?: string;
      momoSalaryApiUser?: string;
      momoSalaryApiKey?: string;
    }
  ) =>
    request<{
      ok: boolean;
      channel: string;
      mode?: string;
      detail: string;
    }>(`/api/workspace/businesses/${encodeURIComponent(id)}/test-payment`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  createBranch: (body: Record<string, unknown>) =>
    request<Branch>('/api/workspace/branches', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateBranch: (id: string, body: Record<string, unknown>) =>
    request<Branch>(`/api/workspace/branches/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteBranch: (id: string) =>
    request<{ ok: boolean }>(`/api/workspace/branches/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  createDepartment: (body: Record<string, unknown>) =>
    request<Department>('/api/workspace/departments', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  deleteDepartment: (id: string) =>
    request<{ ok: boolean }>(`/api/workspace/departments/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  createMoneyAccount: (body: Record<string, unknown>) =>
    request<MoneyAccount>('/api/workspace/money-accounts', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateMoneyAccount: (id: string, body: Record<string, unknown>) =>
    request<MoneyAccount>(`/api/workspace/money-accounts/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteMoneyAccount: (id: string) =>
    request<{ ok: boolean }>(`/api/workspace/money-accounts/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  createCustomer: (body: Record<string, unknown>) =>
    request<Customer>('/api/workspace/customers', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateCustomer: (id: string, body: Record<string, unknown>) =>
    request<Customer>(`/api/workspace/customers/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteCustomer: (id: string) =>
    request<{ ok: boolean }>(`/api/workspace/customers/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  addCustomerCredit: (
    id: string,
    body: {
      amount: number;
      method: 'cash' | 'mobile_money' | 'bank_transfer' | 'card';
      moneyAccountId?: string;
      reference?: string;
      entryDate?: string;
      notes?: string;
      sendSms?: boolean;
    }
  ) =>
    request<{
      entry: CustomerCreditEntry;
      customer: Customer;
      creditBalance: number;
      smsSent: boolean;
    }>(`/api/workspace/customers/${encodeURIComponent(id)}/credits`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  reverseCustomerCredit: (customerId: string, entryId: string) =>
    request<{
      ok: boolean;
      customer: Customer;
      creditBalance: number;
    }>(
      `/api/workspace/customers/${encodeURIComponent(customerId)}/credits/${encodeURIComponent(entryId)}`,
      { method: 'DELETE' }
    ),
  setCustomerBlacklist: (
    id: string,
    body: {
      blacklisted: boolean;
      reasonType?: BlacklistReasonType;
      reason?: string;
      note?: string;
    }
  ) =>
    request<Customer>(`/api/workspace/customers/${encodeURIComponent(id)}/blacklist`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  checkCustomerBlacklist: (body: {
    businessId: string;
    customerId?: string;
    name?: string;
    phone?: string;
    email?: string;
    excludeCustomerId?: string;
  }) =>
    request<{ blacklisted: boolean; match: BlacklistMatch | null }>(
      '/api/workspace/customers/blacklist-check',
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    ),
  bulkImportCustomers: (body: {
    businessId: string;
    mode?: 'skip' | 'update';
    accountingMode?: 'opening_balance' | 'revenue';
    defaultSourceSystem?: string;
    rows: Array<Record<string, unknown>>;
  }) =>
    request<{
      customersCreated: number;
      customersUpdated: number;
      skipped: number;
      balancesAddedCount: number;
      totalBalanceAdded: number;
      errors: string[];
    }>('/api/workspace/customers/import-bulk', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  createSupplier: (body: Record<string, unknown>) =>
    request<Supplier>('/api/workspace/suppliers', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateSupplier: (id: string, body: Record<string, unknown>) =>
    request<Supplier>(`/api/workspace/suppliers/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteSupplier: (id: string) =>
    request<{ ok: boolean }>(`/api/workspace/suppliers/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  paySupplier: (id: string, body: Record<string, unknown>) =>
    request<{ supplierPayment: SupplierPayment; expense: ExpenseRecord }>(
      `/api/workspace/suppliers/${encodeURIComponent(id)}/pay`,
      { method: 'POST', body: JSON.stringify(body) }
    ),
  receiveSupplierPayment: (id: string, body: Record<string, unknown>) =>
    request<{ supplierPayment: SupplierPayment; stockItem?: StockItem }>(
      `/api/workspace/supplier-payments/${encodeURIComponent(id)}/receive`,
      { method: 'POST', body: JSON.stringify(body) }
    ),
  createItem: (body: Record<string, unknown>) =>
    request<CatalogItem>('/api/workspace/items', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  bulkImportItems: (body: {
    businessId: string;
    mode?: 'skip' | 'update';
    items: Array<Record<string, unknown>>;
  }) =>
    request<{
      created: number;
      updated: number;
      skipped: number;
      errors: string[];
    }>('/api/workspace/items/bulk', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  recalculateItemsPricing: (body: {
    businessId: string;
    itemIds?: string[];
    flexyNonDesignerRate: number;
    flexyDesignerRate: number;
    savNonDesignerRate: number;
    savDesignerRate: number;
    productionCostPercent: number;
    recalculateLargeFormatPrices?: boolean;
    recalculateCost?: boolean;
    onlyMissingPrices?: boolean;
    onlyMissingCost?: boolean;
    updateBusinessDefaults?: boolean;
  }) =>
    request<{
      updatedCount: number;
      skippedCount: number;
      businessUpdated: boolean;
    }>('/api/workspace/items/recalculate-pricing', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateItem: (id: string, body: Record<string, unknown>) =>
    request<CatalogItem>(`/api/workspace/items/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteItem: (id: string) =>
    request<{ ok: boolean }>(`/api/workspace/items/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  createQuotation: (body: Record<string, unknown>) =>
    request<Quotation>('/api/workspace/quotations', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateQuotation: (id: string, body: Record<string, unknown>) =>
    request<Quotation>(`/api/workspace/quotations/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteQuotation: (id: string) =>
    request<{ ok: boolean }>(`/api/workspace/quotations/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  convertQuotation: (id: string) =>
    request<Invoice>(`/api/workspace/quotations/${id}/convert`, {
      method: 'POST',
    }),
  sendQuotationSms: (id: string, body?: { phone?: string; message?: string }) =>
    request<{
      ok: boolean;
      provider: string;
      senderId: string;
      recipient: string;
      detail: string;
      quoteLink: string;
      quotation: Quotation;
    }>(`/api/workspace/quotations/${encodeURIComponent(id)}/send-sms`, {
      method: 'POST',
      body: JSON.stringify(body || {}),
    }),
  createPriceSample: (body: Record<string, unknown>) =>
    request<PriceSampleList>('/api/workspace/price-samples', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updatePriceSample: (id: string, body: Record<string, unknown>) =>
    request<PriceSampleList>(`/api/workspace/price-samples/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deletePriceSample: (id: string) =>
    request<{ ok: boolean }>(`/api/workspace/price-samples/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  sendPriceSampleSms: (id: string, body?: { phone?: string; message?: string }) =>
    request<{
      ok: boolean;
      provider: string;
      senderId: string;
      recipient: string;
      detail: string;
      sampleLink: string;
      sample: PriceSampleList;
    }>(`/api/workspace/price-samples/${encodeURIComponent(id)}/send-sms`, {
      method: 'POST',
      body: JSON.stringify(body || {}),
    }),
  createInvoice: (body: Record<string, unknown>) =>
    request<Invoice>('/api/workspace/invoices', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateInvoice: (id: string, body: Record<string, unknown>) =>
    request<Invoice>(`/api/workspace/invoices/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  voidInvoice: (id: string) =>
    request<{ ok: boolean }>(`/api/workspace/invoices/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  writeOffInvoice: (id: string, body?: { reason?: string }) =>
    request<{ invoice: Invoice; writtenOffAmount: number }>(
      `/api/workspace/invoices/${encodeURIComponent(id)}/write-off`,
      {
        method: 'POST',
        body: JSON.stringify(body || {}),
      }
    ),
  importDebtor: (body: {
    businessId: string;
    customerId?: string;
    customerName: string;
    phone?: string;
    email?: string;
    address?: string;
    partyType?: 'individual' | 'organization';
    debtLimit?: number;
    invoiceNumber?: string;
    issueDate?: string;
    dueDate?: string;
    totalAmount: number;
    paidAmount?: number;
    description?: string;
    sourceSystem?: string;
    accountingMode?: 'opening_balance' | 'revenue';
    notes?: string;
  }) =>
    request<{ invoice: Invoice; customer: Customer; customerCreated: boolean }>(
      '/api/workspace/debtors/import-single',
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    ),
  bulkImportDebtors: (body: {
    businessId: string;
    mode?: 'skip' | 'update';
    accountingMode?: 'opening_balance' | 'revenue';
    defaultSourceSystem?: string;
    rows: Array<Record<string, unknown>>;
  }) =>
    request<{
      created: number;
      updated: number;
      skipped: number;
      customersCreated: number;
      totalBalanceImported: number;
      errors: string[];
    }>('/api/workspace/debtors/import-bulk', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  recordPayment: (body: Record<string, unknown>) =>
    request<{
      payment: Payment;
      invoice: Invoice;
      appliedAmount?: number;
      totalApplied?: number;
      creditedAmount?: number;
      changeReturned?: number;
      remainingCustomerDebt?: number;
      customerCreditBalance?: number;
      settledInvoices?: Array<{
        invoiceId: string;
        invoiceNumber: string;
        amountPaid: number;
        remaining: number;
        status: string;
      }>;
      receiptUrl?: string;
      receiptDownloadUrl?: string;
      reviewUrl?: string;
      smsSent?: boolean;
      blacklistCleared?: boolean;
    }>('/api/workspace/payments', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  recordWrittenOffRecovery: (
    invoiceId: string,
    body: {
      amount: number;
      method: 'cash' | 'mobile_money' | 'bank_transfer' | 'card';
      moneyAccountId?: string;
      reference?: string;
      paymentDate?: string;
      notes?: string;
    }
  ) =>
    request<{
      payment: Payment;
      invoice: Invoice;
      appliedAmount: number;
      creditedAmount: number;
      remainingWrittenOff: number;
      customerCreditBalance: number;
      fullyRecovered: boolean;
      receiptUrl?: string;
      receiptDownloadUrl?: string;
      smsSent?: boolean;
    }>(`/api/workspace/invoices/${encodeURIComponent(invoiceId)}/recover`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  deletePayment: (id: string) =>
    request<{ ok: boolean }>(`/api/workspace/payments/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  createPrintJob: (body: Record<string, unknown>) =>
    request<PrintJob>('/api/workspace/print-jobs', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updatePrintJob: (id: string, body: Record<string, unknown>) =>
    request<PrintJob>(`/api/workspace/print-jobs/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deletePrintJob: (id: string) =>
    request<{ ok: boolean }>(`/api/workspace/print-jobs/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  getPrintJobPickupLink: (id: string) =>
    request<{ token: string; url: string }>(`/api/workspace/print-jobs/${encodeURIComponent(id)}/pickup-link`, {
      method: 'POST',
    }),
  resendPrintJobPickupSms: (id: string) =>
    request<{ ok: boolean; smsSent: boolean; smsDetail: string; url: string; job: PrintJob }>(
      `/api/workspace/print-jobs/${encodeURIComponent(id)}/resend-pickup-sms`,
      {
        method: 'POST',
      }
    ),
  assignPrintJobRider: (
    id: string,
    body: {
      riderName: string;
      riderPhone: string;
      deliveryFee?: number | null;
      sendSms?: boolean;
    }
  ) =>
    request<{ ok: boolean; smsSent: boolean; smsDetail: string; url: string; job: PrintJob }>(
      `/api/workspace/print-jobs/${encodeURIComponent(id)}/assign-rider`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    ),
  createExpense: (body: Record<string, unknown>) =>
    request<ExpenseRecord>('/api/workspace/expenses', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateExpense: (id: string, body: Record<string, unknown>) =>
    request<ExpenseRecord>(`/api/workspace/expenses/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteExpense: (id: string) =>
    request<{ ok: boolean }>(`/api/workspace/expenses/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  createStock: (body: Record<string, unknown>) =>
    request<StockItem>('/api/workspace/stock', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateStockQty: (id: string, quantityOnHand: number) =>
    request<StockItem>(`/api/workspace/stock/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ quantityOnHand }),
    }),
  deleteStock: (id: string) =>
    request<{ ok: boolean }>(`/api/workspace/stock/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  createPurchaseOrder: (body: Record<string, unknown>) =>
    request<PurchaseOrder>('/api/workspace/purchase-orders', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updatePurchaseOrder: (id: string, body: Record<string, unknown>) =>
    request<PurchaseOrder>(`/api/workspace/purchase-orders/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deletePurchaseOrder: (id: string) =>
    request<{ ok: boolean }>(`/api/workspace/purchase-orders/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  createMomoBalance: (body: Record<string, unknown>) =>
    request<MomoDailyBalance>('/api/workspace/momo-balances', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  createEmployee: (body: Record<string, unknown>) =>
    request<Employee>('/api/workspace/employees', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  enrollCeoEmployee: (
    businessId: string,
    body?: { userId?: string; basicSalary?: number; allowances?: number; savingsDeduction?: number; jobTitle?: string }
  ) =>
    request<{ employee: Employee; created: boolean }>('/api/workspace/employees/enroll-ceo', {
      method: 'POST',
      body: JSON.stringify({ businessId, ...(body || {}) }),
    }),
  updateEmployee: (id: string, body: Record<string, unknown>) =>
    request<Employee>(`/api/workspace/employees/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteEmployee: (id: string) =>
    request<{ ok: boolean }>(`/api/workspace/employees/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  runPayroll: (businessId: string, monthLabel: string, force = false) =>
    request<PayrollRun>('/api/workspace/payroll-runs', {
      method: 'POST',
      body: JSON.stringify({ businessId, monthLabel, force }),
    }),
  updatePayrollRunStatus: (id: string, status: 'draft' | 'approved' | 'paid') =>
    request<
      PayrollRun & {
        smsSummary?: { sent: number; failed: number; skipped: number; detail: string };
      }
    >(`/api/workspace/payroll-runs/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  deletePayrollRun: (id: string) =>
    request<{ ok: boolean; reversedSavingsCount?: number }>(
      `/api/workspace/payroll-runs/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    ),
  createUser: (body: {
    fullName: string;
    email: string;
    phone?: string;
    role: string;
    businessId?: string | null;
    password?: string;
    linkEmployeeId?: string | null;
  }) =>
    request<{ user: SafeUser; temporaryPassword?: string; smsSent?: boolean; smsDetail?: string }>(
      '/api/workspace/users',
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    ),
  recordPayePayment: (body: {
    businessId: string;
    payrollRunId?: string;
    periodLabel: string;
    amount: number;
    paymentDate: string;
    paymentMethod: 'bank_transfer' | 'momo' | 'cash' | 'cheque';
    moneyAccountId?: string;
    reference: string;
    notes?: string;
  }) =>
    request<{
      payment: PayePaymentRecord;
      expense: ExpenseRecord;
      journalEntry: JournalEntry;
      payrollRun: PayrollRun | null;
    }>('/api/workspace/paye-payments', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  recordSsnitPayment: (body: {
    businessId: string;
    payrollRunId?: string;
    periodLabel?: string;
    employeeSsnit?: number;
    employerSsnit?: number;
    amount?: number;
    paymentDate?: string;
    paymentMethod?: 'bank_transfer' | 'momo' | 'cash' | 'cheque';
    moneyAccountId?: string;
    reference?: string;
    notes?: string;
  }) =>
    request<{
      payment: SsnitPaymentRecord;
      expense: ExpenseRecord;
      journalEntry: JournalEntry;
      payrollRun: PayrollRun | null;
    }>('/api/workspace/ssnit-payments', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateUserAccess: (id: string, body: Record<string, unknown>) =>
    request<SafeUser>(`/api/workspace/users/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteUser: (id: string) =>
    request<{ ok: boolean }>(`/api/workspace/users/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  resetUserPassword: (id: string) =>
    request<{ ok: boolean; email: string; temporaryPassword: string }>(
      `/api/workspace/users/${encodeURIComponent(id)}/reset-password`,
      { method: 'POST' }
    ),
  resetSystemData: (body: {
    scope: 'payments_expenses' | 'sales' | 'payroll' | 'recruitment' | 'all_transactions' | 'wipe_all';
    confirmPhrase: string;
    password: string;
    removeNonAdminUsers?: boolean;
    zeroAccountBalances?: boolean;
  }) =>
    request<{ ok: boolean; cleared: string[]; snapshotFilename?: string }>('/api/workspace/system/reset', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  restoreLegacyData: (body: {
    collections: Record<string, unknown[]>;
    settings?: Record<string, unknown>;
    rolePermissions?: Record<string, unknown>;
    mode: 'merge' | 'replace';
    targetBusinessId?: string;
    preserveCurrentAdmin?: boolean;
    password: string;
    confirmPhrase?: string;
  }) =>
    request<{
      ok: boolean;
      mode: 'merge' | 'replace';
      totalAdded: number;
      summary: Array<{ collection: string; added: number; skipped: number; total: number }>;
      snapshotFilename: string;
    }>('/api/workspace/system/restore-legacy', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  listSystemSnapshots: () =>
    request<{
      snapshots: Array<{
        filename: string;
        sizeBytes: number;
        exportedAt: string;
        reason: string;
        counts: Record<string, number>;
      }>;
    }>('/api/workspace/system/snapshots'),
  rollbackSystemSnapshot: (
    filename: string,
    body: { password: string; confirmPhrase: string }
  ) =>
    request<{ ok: boolean; restoredFrom: string; preRollbackBackup: string }>(
      `/api/workspace/system/snapshots/${encodeURIComponent(filename)}/rollback`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    ),
  sendApplicationEmail: (body: {
    scope: 'recruitment' | 'apprenticeship';
    applicationId: string;
    subject?: string;
    message?: string;
  }) =>
    request<EmailNotificationLog>('/api/workspace/applications/send-email', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  retryEmailNotification: (id: string) =>
    request<EmailNotificationLog>(`/api/workspace/email-logs/${encodeURIComponent(id)}/retry`, {
      method: 'POST',
    }),
  sendTestEmail: (to: string) =>
    request<EmailNotificationLog>('/api/workspace/email-logs/test', {
      method: 'POST',
      body: JSON.stringify({ to }),
    }),
  updateGlobalSettings: (body: Record<string, unknown>) =>
    request<GlobalSettings>('/api/workspace/settings', {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  saveBoardMembers: (members: BoardMember[]) =>
    request<BoardMember[]>('/api/workspace/board-members', {
      method: 'PUT',
      body: JSON.stringify({ members }),
    }),
  updateInquiry: (
    id: string,
    payload:
      | 'new'
      | 'replied'
      | {
          status?: 'new' | 'replied';
          onWhatsapp?: boolean;
          preferredChannel?: InquiryContactChannel;
          repliedVia?: InquiryReplyChannel;
          followUpNotes?: string;
        }
  ) =>
    request<PublicInquiry>(`/api/workspace/inquiries/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(typeof payload === 'string' ? { status: payload } : payload),
    }),
  sendInquirySms: (
    id: string,
    body: {
      businessId: string;
      phone?: string;
      message: string;
    }
  ) =>
    request<{
      ok: boolean;
      inquiry: PublicInquiry;
      detail: string;
      messageId?: string;
    }>(`/api/workspace/inquiries/${encodeURIComponent(id)}/send-sms`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  createJobApplication: (body: Record<string, unknown>) =>
    request<JobApplication>('/api/workspace/job-applications', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateJobApplication: (id: string, body: string | Record<string, unknown>) =>
    request<JobApplication>(`/api/workspace/job-applications/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(typeof body === 'string' ? { status: body } : body),
    }),
  deleteJobApplication: (id: string) =>
    request<{ ok: boolean }>(`/api/workspace/job-applications/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  hireJobApplicant: (id: string, body: Record<string, unknown>) =>
    request<{
      application: JobApplication;
      employee: Employee;
      defaultLogin?: DefaultStaffLoginInfo;
    }>(
      `/api/workspace/job-applications/${encodeURIComponent(id)}/hire`,
      { method: 'POST', body: JSON.stringify(body) }
    ),
  createVacancy: (body: Record<string, unknown>) =>
    request<Vacancy>('/api/workspace/vacancies', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateVacancy: (id: string, body: Record<string, unknown>) =>
    request<Vacancy>(`/api/workspace/vacancies/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteVacancy: (id: string) =>
    request<{ ok: boolean }>(`/api/workspace/vacancies/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  createLetterTemplate: (body: Record<string, unknown>) =>
    request<LetterTemplate>('/api/workspace/letter-templates', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateLetterTemplate: (id: string, body: Record<string, unknown>) =>
    request<LetterTemplate>(`/api/workspace/letter-templates/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteLetterTemplate: (id: string) =>
    request<{ ok: boolean }>(`/api/workspace/letter-templates/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  createFormQuestion: (body: Record<string, unknown>) =>
    request<CustomFormQuestion>('/api/workspace/form-questions', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateFormQuestion: (id: string, body: Record<string, unknown>) =>
    request<CustomFormQuestion>(`/api/workspace/form-questions/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteFormQuestion: (id: string) =>
    request<{ ok: boolean }>(`/api/workspace/form-questions/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  saveFormConfig: (
    scope: 'recruitment' | 'apprenticeship',
    businessId: string,
    sections: FormQuestionSection[]
  ) =>
    request<ApplicationFormConfig>(`/api/workspace/form-config/${scope}`, {
      method: 'PUT',
      body: JSON.stringify({ businessId, sections }),
    }),
  restoreFormConfig: (scope: 'recruitment' | 'apprenticeship', businessId: string) =>
    request<ApplicationFormConfig>(`/api/workspace/form-config/${scope}/restore`, {
      method: 'POST',
      body: JSON.stringify({ businessId }),
    }),
  createApprenticeship: (body: Record<string, unknown>) =>
    request<ApprenticeshipProgramme>('/api/workspace/apprenticeships', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateApprenticeship: (id: string, body: Record<string, unknown>) =>
    request<ApprenticeshipProgramme>(`/api/workspace/apprenticeships/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteApprenticeship: (id: string) =>
    request<{ ok: boolean }>(`/api/workspace/apprenticeships/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  createApprenticeshipApplication: (body: Record<string, unknown>) =>
    request<ApprenticeshipApplication>('/api/workspace/apprenticeship-applications', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateApprenticeshipApplication: (id: string, body: Record<string, unknown>) =>
    request<ApprenticeshipApplication>(
      `/api/workspace/apprenticeship-applications/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(body) }
    ),
  deleteApprenticeshipApplication: (id: string) =>
    request<{ ok: boolean }>(
      `/api/workspace/apprenticeship-applications/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    ),
  enrollApprenticePayroll: (id: string, body: Record<string, unknown>) =>
    request<{
      application: ApprenticeshipApplication;
      employee: Employee;
      defaultLogin?: DefaultStaffLoginInfo;
    }>(
      `/api/workspace/apprenticeship-applications/${encodeURIComponent(id)}/enroll-payroll`,
      { method: 'POST', body: JSON.stringify(body) }
    ),
  toggleEmployeeLogin: (employeeId: string, active?: boolean) =>
    request<{ employeeId: string; userId: string; active: boolean; email: string }>(
      `/api/workspace/employees/${encodeURIComponent(employeeId)}/toggle-login`,
      { method: 'POST', body: JSON.stringify({ active }) }
    ),
  updateResignation: (id: string, status: 'submitted' | 'acknowledged' | 'completed') =>
    request<ResignationRecord>(`/api/workspace/hr/resignations/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  createPayItem: (body: Record<string, unknown>) =>
    request<PayItem>('/api/workspace/pay-items', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updatePayItem: (id: string, body: Record<string, unknown>) =>
    request<PayItem>(`/api/workspace/pay-items/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deletePayItem: (id: string) =>
    request<{ ok: boolean }>(`/api/workspace/pay-items/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  assignSavingsBank: (businessId: string, moneyAccountId: string) =>
    request<{ businessId: string; moneyAccountId: string }>('/api/workspace/savings/bank', {
      method: 'PUT',
      body: JSON.stringify({ businessId, moneyAccountId }),
    }),
  requestSavingsWithdrawal: (body: Record<string, unknown>) =>
    request<SavingsWithdrawalRequest>('/api/workspace/savings/withdrawals', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateSavingsWithdrawal: (id: string, status: 'approved' | 'paid' | 'declined') =>
    request<SavingsWithdrawalRequest>(
      `/api/workspace/savings/withdrawals/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify({ status }) }
    ),
  recordSavingsDeposit: (body: Record<string, unknown>) =>
    request<SavingsDepositRecord>('/api/workspace/savings/deposits', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  transferSalaryReserve: (body: {
    businessId: string;
    fromAccountId: string;
    amount: number;
    transferDate?: string;
    reference?: string;
    notes?: string;
  }) =>
    request<{ transfer: SalaryReserveTransfer; fromAccount: MoneyAccount; toAccount: MoneyAccount }>(
      '/api/workspace/salary-reserve/transfer',
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    ),
  applyStaffLoan: (body: Record<string, unknown>) =>
    request<StaffLoan>('/api/workspace/staff-loans', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateStaffLoan: (id: string, body: Record<string, unknown>) =>
    request<StaffLoan>(`/api/workspace/staff-loans/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  createLoan: (body: Record<string, unknown>) =>
    request<BusinessLoan>('/api/workspace/loans', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  repayLoan: (
    id: string,
    amount: number,
    moneyAccountId?: string,
    options?: {
      periods?: Array<{ periodKey: string; label: string; dueDate?: string; amount?: number }>;
      paymentDate?: string;
      reference?: string;
      notes?: string;
    }
  ) =>
    request<BusinessLoan>(`/api/workspace/loans/${encodeURIComponent(id)}/repay`, {
      method: 'POST',
      body: JSON.stringify({
        amount,
        moneyAccountId,
        periods: options?.periods,
        paymentDate: options?.paymentDate,
        reference: options?.reference,
        notes: options?.notes,
      }),
    }),
  reverseLoanRepayment: (loanId: string, periodKey: string) =>
    request<BusinessLoan>(
      `/api/workspace/loans/${encodeURIComponent(loanId)}/repayments/${encodeURIComponent(periodKey)}`,
      { method: 'DELETE' }
    ),
  listInsurancePolicies: (opts?: { businessId?: string; scope?: 'all' | 'business' }) => {
    const q = new URLSearchParams();
    if (opts?.scope === 'all') q.set('scope', 'all');
    else if (opts?.businessId) q.set('businessId', opts.businessId);
    const qs = q.toString();
    return request<InsurancePolicy[]>(`/api/workspace/insurance${qs ? `?${qs}` : ''}`);
  },
  createInsurancePolicy: (body: Record<string, unknown>) =>
    request<InsurancePolicy>('/api/workspace/insurance', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateInsurancePolicy: (id: string, body: Record<string, unknown>) =>
    request<InsurancePolicy>(`/api/workspace/insurance/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteInsurancePolicy: (id: string) =>
    request<{ ok: boolean }>(`/api/workspace/insurance/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  recordInsurancePayment: (id: string, body: Record<string, unknown>) =>
    request<InsurancePolicy>(`/api/workspace/insurance/${encodeURIComponent(id)}/pay`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  reverseInsuranceDeduction: (policyId: string, deductionId: string) =>
    request<InsurancePolicy>(
      `/api/workspace/insurance/${encodeURIComponent(policyId)}/deductions/${encodeURIComponent(deductionId)}`,
      { method: 'DELETE' }
    ),
  runDueInsuranceDeductions: () =>
    request<{
      processedCount: number;
      totalAmount: number;
      details: Array<{ policyId: string; policyName: string; periodLabel: string; amount: number; accountName: string }>;
    }>('/api/workspace/insurance/run-due', { method: 'POST' }),
  getWaterSummary: (businessId: string, period: 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'annual') =>
    request<{
      businessId: string;
      period: string;
      fromDate: string;
      toDate: string;
      production: {
        todayBags: number;
        totalBags: number;
        totalSachets: number;
        targetBags: number;
        efficiencyPct: number;
        rejectedOrDamagedBags: number;
        rejectedSachets: number;
        downtimeMins: number;
        productionCost: number;
        batchCount: number;
      };
      inventory: {
        rawMaterialItems: number;
        rawMaterialValue: number;
        packagingFilmQty: number;
        finishedGoodsBags: number;
        bagsSold: number;
        bagsDispatched: number;
        damagedStockBags: number;
        lowStockAlerts: Array<{ id: string; name: string; quantity: number; reorderLevel: number; unit: string; recommendedQty: number }>;
      };
      sales: {
        todaySales: number;
        totalSales: number;
        cashReceived: number;
        momoReceived: number;
        bankReceived: number;
        creditSales: number;
        outstandingBalances: number;
        totalInvoices: number;
        paidInvoices: number;
        partialInvoices: number;
        unpaidInvoices: number;
      };
      finance: {
        totalRevenue: number;
        costOfProduction: number;
        cogs: number;
        operatingExpenses: number;
        grossProfit: number;
        netOperatingProfit: number;
        cashBalance: number;
        bankBalance: number;
        momoBalance: number;
      };
      distribution: {
        awaitingDelivery: number;
        dispatched: number;
        delivered: number;
        returnedBags: number;
        deliveryExpenses: number;
        driverPerformance: Array<{ driverName: string; trips: number; deliveredBags: number; returnedBags: number }>;
      };
    }>(`/api/workspace/water/summary?businessId=${encodeURIComponent(businessId)}&period=${encodeURIComponent(period)}`),
  createWaterProduct: (body: Record<string, unknown>) =>
    request<WaterProductConfig>('/api/workspace/water/products', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateWaterProduct: (id: string, body: Record<string, unknown>) =>
    request<WaterProductConfig>(`/api/workspace/water/products/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  updateWaterSettings: (businessId: string, body: Record<string, unknown>) =>
    request<WaterSettings>('/api/workspace/water/settings', {
      method: 'PATCH',
      body: JSON.stringify({ businessId, ...body }),
    }),
  createWaterBatch: (body: Record<string, unknown>) =>
    request<WaterProductionBatch>('/api/workspace/water/batches', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateWaterBatch: (id: string, body: Record<string, unknown>) =>
    request<WaterProductionBatch>(`/api/workspace/water/batches/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  createWaterMaterialTx: (body: Record<string, unknown>) =>
    request<{ transaction: WaterInventoryTransaction; stockItem: StockItem }>(
      '/api/workspace/water/materials/transactions',
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    ),
  adjustWaterFinishedGoods: (body: Record<string, unknown>) =>
    request<{ balance: WaterFinishedGoodsBalance; transaction: WaterInventoryTransaction }>(
      '/api/workspace/water/finished-goods/adjust',
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    ),
  createWaterQualityRecord: (body: Record<string, unknown>) =>
    request<{ record: WaterQualityRecord; limitWarnings: string[] }>('/api/workspace/water/quality', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateWaterQualityRecord: (id: string, body: Record<string, unknown>) =>
    request<WaterQualityRecord>(`/api/workspace/water/quality/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  createWaterDistributor: (body: Record<string, unknown>) =>
    request<WaterDistributor>('/api/workspace/water/distributors', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateWaterDistributor: (id: string, body: Record<string, unknown>) =>
    request<WaterDistributor>(`/api/workspace/water/distributors/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  createWaterDelivery: (body: Record<string, unknown>) =>
    request<WaterDeliveryOrder>('/api/workspace/water/deliveries', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateWaterDelivery: (id: string, body: Record<string, unknown>) =>
    request<WaterDeliveryOrder>(`/api/workspace/water/deliveries/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  createWaterReturn: (body: Record<string, unknown>) =>
    request<WaterReturnRecord>('/api/workspace/water/returns', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateWaterReturn: (id: string, body: Record<string, unknown>) =>
    request<WaterReturnRecord>(`/api/workspace/water/returns/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  createWaterMaintenance: (body: Record<string, unknown>) =>
    request<WaterMaintenanceLog>('/api/workspace/water/maintenance', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateWaterMaintenance: (id: string, body: Record<string, unknown>) =>
    request<WaterMaintenanceLog>(`/api/workspace/water/maintenance/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  getWaterReports: (businessId: string, from: string, to: string) =>
    request<{
      businessId: string;
      fromDate: string;
      toDate: string;
      production: {
        batchCount: number;
        plannedBags: number;
        actualBags: number;
        approvedBags: number;
        damagedBags: number;
        rejectedSachets: number;
        efficiencyPct: number;
        downtimeMins: number;
        productionCost: number;
        avgCostPerBag: number;
        rows: Array<{
          id: string;
          batchNumber: string;
          productionDate: string;
          productName: string;
          shift: string;
          plannedBags: number;
          actualBags: number;
          approvedBags: number;
          damagedBags: number;
          totalBatchCost: number;
          costPerBag: number;
          status: string;
        }>;
      };
      financial: {
        totalRevenue: number;
        cashReceived: number;
        momoReceived: number;
        bankReceived: number;
        creditSales: number;
        totalReceivables: number;
        productionCost: number;
        operatingExpenses: number;
        grossProfit: number;
        netOperatingProfit: number;
        expensesByCategory: Array<{ category: string; amount: number }>;
      };
      inventory: {
        rawMaterialCount: number;
        rawMaterialsValue: number;
        finishedGoodsBags: number;
        finishedGoodsValue: number;
        ledgerMovements: number;
        rawItems: Array<{
          id: string;
          sku: string;
          name: string;
          unit: string;
          quantityOnHand: number;
          reorderLevel: number;
          unitCost: number;
          totalValue: number;
        }>;
        finishedItems: WaterFinishedGoodsBalance[];
      };
      distribution: {
        totalDeliveries: number;
        dispatchedBags: number;
        deliveredBags: number;
        returnedBags: number;
        deliveryExpenses: number;
        drivers: Array<{
          driverName: string;
          trips: number;
          dispatchedBags: number;
          deliveredBags: number;
          returnedBags: number;
          expenses: number;
        }>;
      };
      qualityAndMaintenance: {
        qcTotal: number;
        qcPassed: number;
        qcFailed: number;
        qcPending: number;
        maintenanceCount: number;
        maintenanceOpen: number;
        maintenanceCost: number;
        maintenanceDowntimeMins: number;
        maintenanceRows: WaterMaintenanceLog[];
      };
    }>(
      `/api/workspace/water/reports?businessId=${encodeURIComponent(businessId)}&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`
    ),
  downloadBackup: () =>
    request<{ exportedAt: string; version: number; state: Record<string, unknown> }>('/api/workspace/backup'),
  restoreBackup: (payload: Record<string, unknown>, password?: string) =>
    request<{ ok: boolean; businesses: number }>('/api/workspace/restore', {
      method: 'POST',
      body: JSON.stringify(
        password
          ? { state: (payload.state as Record<string, unknown> | undefined) || payload, password }
          : payload
      ),
    }),
  createReview: (body: Record<string, unknown>) =>
    request<ServiceReview>('/api/workspace/reviews', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  convertInvoiceRequest: (id: string) =>
    request<Invoice>(`/api/workspace/invoice-requests/${encodeURIComponent(id)}/convert`, {
      method: 'POST',
    }),
  receivePurchaseOrder: (id: string) =>
    request<PurchaseOrder>(`/api/workspace/purchase-orders/${encodeURIComponent(id)}/receive`, {
      method: 'POST',
    }),
  createMomoJournal: (body: Record<string, unknown>) =>
    request<MomoJournalEntry>('/api/workspace/momo-journal', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  createJournalEntry: (body: Record<string, unknown>) =>
    request<JournalEntry>('/api/workspace/journal-entries', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  archiveJournalEntry: (id: string) =>
    request<{ ok: boolean; archived: JournalEntry }>(`/api/workspace/journal-entries/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  restoreJournalEntry: (id: string) =>
    request<{ ok: boolean; entry: JournalEntry }>(
      `/api/workspace/journal-entries/${encodeURIComponent(id)}/restore`,
      { method: 'POST' }
    ),
  permanentDeleteJournalEntry: (id: string) =>
    request<{ ok: boolean }>(`/api/workspace/journal-entries/${encodeURIComponent(id)}/permanent`, {
      method: 'DELETE',
    }),
  autoPostJournals: (businessId: string) =>
    request<{ createdCount: number; entries: JournalEntry[] }>('/api/workspace/ledger/auto-post', {
      method: 'POST',
      body: JSON.stringify({ businessId }),
    }),
  createLedgerAccount: (body: Record<string, unknown>) =>
    request<LedgerAccount>('/api/workspace/ledger-accounts', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  seedCommonLedgerAccounts: (businessId: string) =>
    request<{ addedCount: number; accounts: LedgerAccount[] }>('/api/workspace/ledger-accounts/seed-common', {
      method: 'POST',
      body: JSON.stringify({ businessId }),
    }),
  submitEodStockCount: (body: Record<string, unknown>) =>
    request<{ count: StockCountRecord; stockItems: StockItem[] }>('/api/workspace/stock/eod-count', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  analyzeDailyClosingWithAi: (body: {
    businessId: string;
    closingDate: string;
    details: string;
    cashCounted?: string;
    momoAmount?: string;
    bankAmount?: string;
  }) =>
    request<{
      analysis: {
        summary: string;
        actualCash: number | null;
        actualMomo: number | null;
        actualBank: number | null;
        bankActuals: Array<{ moneyAccountId: string; amount: number }>;
        entries: DailyClosingEntry[];
        notes: string;
        warnings: string[];
        tips: string[];
        questions: string[];
      };
    }>('/api/workspace/daily-closings/ai-analyze', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  createDailyClosing: (body: Record<string, unknown>) =>
    request<{ closing: DailyClosingRecord; stockCount?: StockCountRecord }>('/api/workspace/daily-closings', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateDailyClosing: (id: string, body: Record<string, unknown>) =>
    request<{ closing: DailyClosingRecord }>(`/api/workspace/daily-closings/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  approveDailyClosing: (id: string) =>
    request<{ closing: DailyClosingRecord }>(`/api/workspace/daily-closings/${encodeURIComponent(id)}/approve`, {
      method: 'POST',
    }),
  addDailyClosingAdjustment: (
    id: string,
    body: { channel: 'cash' | 'momo' | 'bank'; moneyAccountId?: string; amount: number; reason: string; reference?: string }
  ) =>
    request<{ closing: DailyClosingRecord }>(`/api/workspace/daily-closings/${encodeURIComponent(id)}/adjustments`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  confirmOpeningCash: (body: { businessId: string; businessDate?: string; confirmedAmount: number; notes?: string }) =>
    request<{ confirmation: OpeningCashConfirmation }>('/api/workspace/opening-cash-confirmations', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateOpeningCashConfirmation: (id: string, body: { confirmedAmount: number; notes?: string }) =>
    request<{ confirmation: OpeningCashConfirmation }>(
      `/api/workspace/opening-cash-confirmations/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(body),
      }
    ),
  createCatalogCategory: (body: { businessId: string; name: string; subCategories?: string[] }) =>
    request<{ category: CatalogCategoryDefinition }>('/api/workspace/catalog-categories', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateCatalogCategory: (id: string, body: { name?: string; subCategories?: string[] }) =>
    request<{ category: CatalogCategoryDefinition }>(
      `/api/workspace/catalog-categories/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(body),
      }
    ),
  deleteCatalogCategory: (id: string) =>
    request<{ ok: boolean; reassignedItems: number }>(
      `/api/workspace/catalog-categories/${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
      }
    ),
  updateLoan: (id: string, body: Record<string, unknown>) =>
    request<BusinessLoan>(`/api/workspace/loans/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteLoan: (id: string) =>
    request<{ ok: boolean }>(`/api/workspace/loans/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  listAssets: (businessId?: string) =>
    request<FixedAsset[]>(
      businessId ? `/api/workspace/assets?businessId=${encodeURIComponent(businessId)}` : '/api/workspace/assets'
    ),
  createAsset: (body: Record<string, unknown>) =>
    request<FixedAsset>('/api/workspace/assets', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateAsset: (id: string, body: Record<string, unknown>) =>
    request<FixedAsset>(`/api/workspace/assets/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteAsset: (id: string) =>
    request<{ ok: boolean }>(`/api/workspace/assets/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  addAssetMaintenance: (id: string, body: Record<string, unknown>) =>
    request<FixedAsset>(`/api/workspace/assets/${encodeURIComponent(id)}/maintenance`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  getAccessControl: () =>
    request<{
      rolePermissions: RolePermissionConfig;
      businessRolePermissions: Record<string, RolePermissionConfig>;
      users: SafeUser[];
      pendingSupplierReceipts: SupplierPayment[];
      archivedJournalCount: number;
    }>('/api/workspace/access-control'),
  saveAccessControl: (rolePermissions: RolePermissionConfig, businessId?: string) =>
    request<{
      businessId?: string;
      rolePermissions: RolePermissionConfig;
      businessRolePermissions?: Record<string, RolePermissionConfig>;
    }>('/api/workspace/access-control', {
      method: 'PUT',
      body: JSON.stringify(businessId ? { rolePermissions, businessId } : { rolePermissions }),
    }),
  runAccountAudit: (businessId: string) =>
    request<AccountAuditReport>('/api/workspace/audit/run', {
      method: 'POST',
      body: JSON.stringify({ businessId }),
    }),
  generateClockTimerToken: (businessId: string) =>
    request<{ token: string; business: Business }>(
      `/api/workspace/businesses/${encodeURIComponent(businessId)}/clock-timer/token`,
      { method: 'POST' }
    ),
  recordAttendance: (body: Record<string, unknown>) =>
    request<AttendanceRecord>('/api/workspace/hr/attendance', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  punchAttendance: (body: {
    businessId: string;
    employeeId?: string;
    staffNumber?: string;
    clockPin?: string;
    event?: 'in' | 'out' | 'auto';
    date?: string;
    time?: string;
    deviceId?: string;
    notes?: string;
  }) =>
    request<{ ok: boolean; action: 'clock_in' | 'clock_out' | 'already_clocked_in'; record: AttendanceRecord }>(
      '/api/workspace/hr/attendance/punch',
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    ),
  updateAttendance: (id: string, body: Record<string, unknown>) =>
    request<AttendanceRecord>(`/api/workspace/hr/attendance/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  createLeaveRequest: (body: Record<string, unknown>) =>
    request<LeaveRequest>('/api/workspace/hr/leave', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateLeaveStatus: (id: string, status: 'approved' | 'declined') =>
    request<LeaveRequest>(`/api/workspace/hr/leave/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  createHrLetter: (body: Record<string, unknown>) =>
    request<
      HrLetter & {
        publicUrl?: string;
        smsNotification?: { ok: boolean; detail: string; recipient?: string } | null;
      }
    >('/api/workspace/hr/letters', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateHrLetter: (id: string, body: Record<string, unknown>) =>
    request<HrLetter>(`/api/workspace/hr/letters/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  reviewHrOffer: (
    id: string,
    body: { decision: 'approved_employ' | 'countered'; reason?: string }
  ) =>
    request<
      HrLetter & {
        publicUrl?: string;
        smsNotification?: { ok: boolean; detail: string; recipient?: string } | null;
      }
    >(`/api/workspace/hr/letters/${encodeURIComponent(id)}/review-offer`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  createResignation: (body: Record<string, unknown>) =>
    request<ResignationRecord>('/api/workspace/hr/resignations', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  createFreeGrant: (body: Record<string, unknown>) =>
    request<FreeApprenticeshipGrant>('/api/workspace/free-grants', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  syncBatch: (items: { id: string; kind: string; payload: Record<string, unknown> }[]) =>
    request<{ results: { id: string; ok: boolean; error?: string }[] }>('/api/workspace/sync-batch', {
      method: 'POST',
      body: JSON.stringify({ items }),
    }),
  updateAnnouncements: (body: {
    label?: string;
    speed?: 'slow' | 'normal' | 'fast';
    items: Array<{
      id?: string;
      text: string;
      tone?: WorkspaceAnnouncementTone;
      active: boolean;
    }>;
  }) =>
    request<{ ok: boolean; announcements: WorkspaceAnnouncementsConfig }>('/api/workspace/announcements', {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  previewFiscalPeriodClose: (body: {
    businessId: string;
    periodType: 'annual' | 'period';
    periodLabel: string;
    startDate: string;
    endDate: string;
    nextPeriodLabel: string;
    nextPeriodStartDate: string;
  }) =>
    request<FiscalPeriodClosePreview>('/api/workspace/fiscal-periods/preview', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  closeFiscalPeriod: (body: {
    businessId: string;
    periodType: 'annual' | 'period';
    periodLabel: string;
    startDate: string;
    endDate: string;
    nextPeriodLabel: string;
    nextPeriodStartDate: string;
    notes?: string;
    autoPostUnposted?: boolean;
    acknowledgeCritical?: boolean;
  }) =>
    request<FiscalPeriodClosingRecord>('/api/workspace/fiscal-periods/close', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  reopenFiscalPeriod: (id: string, reason: string) =>
    request<FiscalPeriodClosingRecord>(`/api/workspace/fiscal-periods/${encodeURIComponent(id)}/reopen`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  getFiscalPeriodReport: (id: string) =>
    request<FiscalPeriodClosingRecord>(`/api/workspace/fiscal-periods/${encodeURIComponent(id)}`),
  getPrintingAccountingOverview: (params: {
    businessId: string;
    preset?: string;
    startDate?: string;
    endDate?: string;
  }) => {
    const qs = new URLSearchParams({
      businessId: params.businessId,
      ...(params.preset ? { preset: params.preset } : {}),
      ...(params.startDate ? { startDate: params.startDate } : {}),
      ...(params.endDate ? { endDate: params.endDate } : {}),
    });
    return request<{
      accessLevel: 'full' | 'cashier';
      canApproveExpenses: boolean;
      canManageAccounts: boolean;
      canReverseEntries: boolean;
      report: import('./printingAccounting').PrintingAccountingReport;
      ledgerAccounts: LedgerAccount[];
      journalEntries: JournalEntry[];
      accountTransfers: AccountTransfer[];
      suppliers: Supplier[];
      payrollRuns: PayrollRun[];
      auditLogs: AuditLogEntry[];
    }>(`/api/printing-accounting/overview?${qs.toString()}`);
  },
  seedPrintingAccounts: (businessId: string) =>
    request<{ addedCount: number; updatedCount: number }>('/api/printing-accounting/accounts/seed', {
      method: 'POST',
      body: JSON.stringify({ businessId }),
    }),
  createPrintingAccount: (body: Record<string, unknown>) =>
    request<LedgerAccount>('/api/printing-accounting/accounts', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updatePrintingAccount: (id: string, body: Record<string, unknown>) =>
    request<LedgerAccount>(`/api/printing-accounting/accounts/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  createPrintingExpense: (body: Record<string, unknown>) =>
    request<{ expense: ExpenseRecord; journal?: JournalEntry }>('/api/printing-accounting/expenses', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  approvePrintingExpense: (id: string) =>
    request<{ expense: ExpenseRecord; journal?: JournalEntry }>(
      `/api/printing-accounting/expenses/${encodeURIComponent(id)}/approve`,
      { method: 'POST' }
    ),
  rejectPrintingExpense: (id: string, reason: string) =>
    request<{ expense: ExpenseRecord }>(
      `/api/printing-accounting/expenses/${encodeURIComponent(id)}/reject`,
      { method: 'POST', body: JSON.stringify({ reason }) }
    ),
  reversePrintingExpense: (id: string, reason: string) =>
    request<{ expense: ExpenseRecord; reversalJournal?: JournalEntry }>(
      `/api/printing-accounting/expenses/${encodeURIComponent(id)}/reverse`,
      { method: 'POST', body: JSON.stringify({ reason }) }
    ),
  createPrintingSupplierBill: (body: Record<string, unknown>) =>
    request<{ bill: SupplierBill; journal: JournalEntry }>('/api/printing-accounting/supplier-bills', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  payPrintingSupplierBill: (id: string, body: Record<string, unknown>) =>
    request<{ bill: SupplierBill; journal: JournalEntry }>(
      `/api/printing-accounting/supplier-bills/${encodeURIComponent(id)}/pay`,
      { method: 'POST', body: JSON.stringify(body) }
    ),
  createPrintingTransfer: (body: Record<string, unknown>) =>
    request<{ transfer: AccountTransfer; journal: JournalEntry }>('/api/printing-accounting/transfers', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  createPrintingJournalEntry: (body: {
    businessId: string;
    entryDate: string;
    memo: string;
    lines: Array<{ accountCode: string; accountName?: string; debit: number; credit: number; memo?: string }>;
  }) =>
    request<JournalEntry>('/api/printing-accounting/journal-entries', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  reversePrintingJournalEntry: (id: string, reason: string) =>
    request<{ original: JournalEntry; reversal: JournalEntry }>(
      `/api/printing-accounting/journal-entries/${encodeURIComponent(id)}/reverse`,
      { method: 'POST', body: JSON.stringify({ reason }) }
    ),
  postPrintingPayrollRun: (id: string) =>
    request<{ journal: JournalEntry }>(`/api/printing-accounting/payroll/${encodeURIComponent(id)}/post`, {
      method: 'POST',
    }),
  syncPostPrintingJournals: (businessId: string) =>
    request<{ createdCount: number }>('/api/printing-accounting/sync-post', {
      method: 'POST',
      body: JSON.stringify({ businessId }),
    }),

  // Debtor Classification & Automated Communication Centre
  getDebtorCentreOverview: (businessId: string) =>
    request<{
      businessId: string;
      businessName: string;
      businessPhone: string;
      currency: string;
      canManage: boolean;
      smsReady: boolean;
      smsProvider: string;
      smsSenderId: string;
      whatsappReady: boolean;
      settings: import('../types/ggap').DebtorReminderSettings;
      groups: import('../types/ggap').DebtorGroupConfig[];
      records: import('./debtorClassification').ComputedDebtorRecord[];
      groupSummary: Array<{ key: string; name: string; count: number; totalBalance: number }>;
      ageingSummary: Array<{ key: string; label: string; shortLabel: string; count: number; totalBalance: number }>;
      totalOutstanding: number;
      commLogs: import('../types/ggap').DebtorCommunicationLog[];
    }>(`/api/debtor-centre/overview?businessId=${encodeURIComponent(businessId)}`),

  createDebtorGroup: (body: {
    businessId: string;
    name: string;
    description?: string;
    messageTemplate: string;
    minDaysOverdue?: number;
  }) =>
    request<import('../types/ggap').DebtorGroupConfig>('/api/debtor-centre/groups', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  updateDebtorGroup: (
    key: string,
    body: {
      businessId: string;
      name?: string;
      description?: string;
      messageTemplate?: string;
      active?: boolean;
      minDaysOverdue?: number | null;
    }
  ) =>
    request<import('../types/ggap').DebtorGroupConfig>(
      `/api/debtor-centre/groups/${encodeURIComponent(key)}`,
      { method: 'PATCH', body: JSON.stringify(body) }
    ),

  updateDebtorProfile: (
    customerId: string,
    body: {
      businessId: string;
      manualGroupKey?: string | null;
      autoClassified?: boolean;
      customerPartyType?: 'individual' | 'organization';
      arrangementStatus?: 'none' | 'promised' | 'installment' | 'escalated';
      agreedInstallmentAmount?: number | string | null;
      nextInstallmentDueDate?: string;
      promisedPaymentDate?: string;
      followUpStatus?: import('../types/ggap').DebtorFollowUpStatus;
      missedPromisesCount?: number;
      ignoredRemindersCount?: number;
      notes?: string;
    }
  ) =>
    request<import('../types/ggap').DebtorClassificationProfile>(
      `/api/debtor-centre/profiles/${encodeURIComponent(customerId)}`,
      { method: 'PUT', body: JSON.stringify(body) }
    ),

  updateDebtorReminderSettings: (body: {
    businessId: string;
    duplicateCooldownHours?: number;
    longOutstandingDays?: number;
    criticalMissedPromisesThreshold?: number;
    autoRemindersEnabled?: boolean;
  }) =>
    request<import('../types/ggap').DebtorReminderSettings>('/api/debtor-centre/settings', {
      method: 'PUT',
      body: JSON.stringify(body),
    }),

  sendDebtorReminders: (body: {
    businessId: string;
    channel: 'sms' | 'whatsapp';
    recipients: Array<{ customerId: string; message?: string; forceResend?: boolean }>;
  }) =>
    request<{
      sent: number;
      failed: number;
      blockedDuplicates: number;
      blockedInvalid: number;
      results: import('../types/ggap').DebtorCommunicationLog[];
    }>('/api/debtor-centre/send', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  resendDebtorCommLog: (logId: string) =>
    request<import('../types/ggap').DebtorCommunicationLog>(
      `/api/debtor-centre/comm-logs/${encodeURIComponent(logId)}/resend`,
      { method: 'POST' }
    ),

  getDebtorCentreReports: (params: {
    businessId: string;
    period?: import('./debtorClassification').DebtorReportPeriod;
    from?: string;
    to?: string;
  }) => {
    const qs = new URLSearchParams({ businessId: params.businessId });
    if (params.period) qs.set('period', params.period);
    if (params.from) qs.set('from', params.from);
    if (params.to) qs.set('to', params.to);
    return request<{
      businessId: string;
      businessName: string;
      currency: string;
      period: string;
      range: { from: string; to: string; label: string };
      summary: {
        totalOutstanding: number;
        totalOverdue: number;
        totalLongOutstanding: number;
        totalInstallment: number;
        totalCorporate: number;
        debtorCount: number;
        recoveredInPeriod: number;
        smsSentInPeriod: number;
        smsFailedInPeriod: number;
      };
      byGroup: Array<{ key: string; name: string; count: number; totalBalance: number }>;
      byCustomer: Array<{
        customerId: string;
        customerName: string;
        phone: string;
        partyType: string;
        groupName: string;
        ageingLabel: string;
        daysOutstanding: number;
        originalAmount: number;
        amountPaid: number;
        outstandingBalance: number;
        followUpStatus: string;
      }>;
      ageingAnalysis: Array<{ key: string; label: string; count: number; totalBalance: number }>;
      recoveryHistory: Array<{
        id: string;
        date: string;
        receiptNumber: string;
        invoiceNumber: string;
        customerName: string;
        method: string;
        amount: number;
      }>;
      smsHistory: import('../types/ggap').DebtorCommunicationLog[];
      byBusiness: Array<{
        businessId: string;
        businessName: string;
        currency: string;
        debtorCount: number;
        totalOutstanding: number;
        overdueBalance: number;
      }>;
    }>(`/api/debtor-centre/reports?${qs.toString()}`);
  },
};

