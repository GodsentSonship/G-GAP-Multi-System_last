import type {
  ApprenticeshipApplication,
  ApprenticeshipProgramme,
  AttendanceRecord,
  AuditLogEntry,
  BoardMember,
  Branch,
  Business,
  BusinessLoan,
  CatalogItem,
  Customer,
  Department,
  Employee,
  ExpenseRecord,
  FreeApprenticeshipGrant,
  GlobalSettings,
  HrLetter,
  Invoice,
  InvoiceRequest,
  JobApplication,
  JournalEntry,
  LeaveRequest,
  LedgerAccount,
  MomoDailyBalance,
  MomoJournalEntry,
  MoneyAccount,
  Payment,
  PayrollRun,
  PrintJob,
  PublicInquiry,
  PurchaseOrder,
  Quotation,
  ResignationRecord,
  ServiceReview,
  StockItem,
  Supplier,
  UserAccount,
  Vacancy,
} from '../types/ggap';

export type SafeUser = Omit<UserAccount, 'passwordHash'>;

export interface PublicSiteData {
  settings: GlobalSettings;
  businesses: Business[];
  branches: Branch[];
  boardMembers: BoardMember[];
  vacancies: Vacancy[];
  apprenticeshipProgrammes: ApprenticeshipProgramme[];
}

export interface WorkspaceData {
  user: SafeUser;
  settings: GlobalSettings;
  businesses: Business[];
  branches: Branch[];
  departments: Department[];
  customers: Customer[];
  suppliers: Supplier[];
  items: CatalogItem[];
  quotations: Quotation[];
  invoices: Invoice[];
  invoiceRequests: InvoiceRequest[];
  payments: Payment[];
  printJobs: PrintJob[];
  stockItems: StockItem[];
  purchaseOrders: PurchaseOrder[];
  moneyAccounts: MoneyAccount[];
  ledgerAccounts: LedgerAccount[];
  expenses: ExpenseRecord[];
  momoJournal: MomoJournalEntry[];
  journalEntries: JournalEntry[];
  employees: Employee[];
  payrollRuns: PayrollRun[];
  attendanceRecords: AttendanceRecord[];
  leaveRequests: LeaveRequest[];
  hrLetters: HrLetter[];
  resignations: ResignationRecord[];
  serviceReviews: ServiceReview[];
  vacancies: Vacancy[];
  jobApplications: JobApplication[];
  apprenticeshipProgrammes: ApprenticeshipProgramme[];
  apprenticeshipApplications: ApprenticeshipApplication[];
  freeGrants: FreeApprenticeshipGrant[];
  inquiries: PublicInquiry[];
  momoBalances: MomoDailyBalance[];
  businessLoans: BusinessLoan[];
  auditLogs: AuditLogEntry[];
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

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const token = getStoredToken();
  const res = await fetch(url, {
    credentials: 'include',
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'fetch',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options?.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) {
    setStoredToken(null);
  }
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  getPublicSite: () => request<PublicSiteData>('/api/public/site'),
  submitInquiry: (body: { name: string; phone: string; email: string; subject: string; message: string }) =>
    request<PublicInquiry>('/api/public/inquiries', { method: 'POST', body: JSON.stringify(body) }),
  applyVacancy: (
    vacancyId: string,
    body: { fullName: string; phone: string; email: string; qualifications: string; coverNote: string }
  ) =>
    request<JobApplication>(`/api/public/vacancies/${vacancyId}/apply`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  applyApprenticeship: (
    programmeId: string,
    body: { fullName: string; phone: string; email: string; guardianPhone: string; address: string }
  ) =>
    request<ApprenticeshipApplication>(`/api/public/apprenticeship/${programmeId}/apply`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  lookupApprenticeship: (code: string) =>
    request<ApprenticeshipApplication>(`/api/public/apprenticeship/lookup/${encodeURIComponent(code)}`),
  getApprenticeshipDocument: (token: string) =>
    request<{ application: ApprenticeshipApplication; programme?: ApprenticeshipProgramme; settings: GlobalSettings }>(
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
  initPublicPaystack: (id: string, body: { amount?: number; email?: string; callbackUrl?: string }) =>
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
      invoiceNumber: string;
      customerName: string;
      submitted: boolean;
      review: ServiceReview | null;
    }>(`/api/public/review/${encodeURIComponent(token)}`),
  submitPublicReview: (token: string, body: Record<string, unknown>) =>
    request<ServiceReview>(`/api/public/review/${encodeURIComponent(token)}`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  getPublicOffer: (token: string) =>
    request<{ letter: HrLetter; business?: Business }>(`/api/public/offer/${encodeURIComponent(token)}`),
  respondPublicOffer: (token: string, decision: 'accepted' | 'declined') =>
    request<HrLetter>(`/api/public/offer/${encodeURIComponent(token)}/respond`, {
      method: 'POST',
      body: JSON.stringify({ decision }),
    }),

  getMe: async () => {
    const data = await request<{ user: SafeUser | null; token?: string | null }>('/api/auth/me');
    if (data.token) setStoredToken(data.token);
    if (!data.user) setStoredToken(null);
    return data;
  },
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
    request<{ sent: boolean; demoHint: string }>('/api/auth/request-reset', {
      method: 'POST',
      body: JSON.stringify({ email, phone }),
    }),
  confirmReset: (email: string, code: string, password: string) =>
    request<{ ok: boolean }>('/api/auth/confirm-reset', {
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
  updateProfile: (body: Record<string, unknown>) =>
    request<{ user: SafeUser }>('/api/workspace/profile', {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  createBusiness: (body: Record<string, unknown>) =>
    request<Business>('/api/workspace/businesses', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateBusiness: (id: string, body: Record<string, unknown>) =>
    request<Business>(`/api/workspace/businesses/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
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
  sendBusinessSms: (id: string, body: { phone: string; message: string; kind?: string }) =>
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
  createItem: (body: Record<string, unknown>) =>
    request<CatalogItem>('/api/workspace/items', {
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
  recordPayment: (body: Record<string, unknown>) =>
    request<{
      payment: Payment;
      invoice: Invoice;
      receiptUrl?: string;
      receiptDownloadUrl?: string;
      reviewUrl?: string;
      smsSent?: boolean;
    }>('/api/workspace/payments', {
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
    request<PayrollRun>(`/api/workspace/payroll-runs/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  updateUserAccess: (id: string, body: Record<string, unknown>) =>
    request<SafeUser>(`/api/workspace/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  updateGlobalSettings: (body: Record<string, unknown>) =>
    request<GlobalSettings>('/api/workspace/settings', {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  updateInquiry: (id: string, status: 'new' | 'replied') =>
    request<PublicInquiry>(`/api/workspace/inquiries/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  updateJobApplication: (id: string, status: string) =>
    request<JobApplication>(`/api/workspace/job-applications/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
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
  createLoan: (body: Record<string, unknown>) =>
    request<BusinessLoan>('/api/workspace/loans', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  repayLoan: (id: string, amount: number, moneyAccountId?: string) =>
    request<BusinessLoan>(`/api/workspace/loans/${encodeURIComponent(id)}/repay`, {
      method: 'POST',
      body: JSON.stringify({ amount, moneyAccountId }),
    }),
  downloadBackup: () =>
    request<{ exportedAt: string; version: number; state: Record<string, unknown> }>('/api/workspace/backup'),
  restoreBackup: (payload: Record<string, unknown>) =>
    request<{ ok: boolean; businesses: number }>('/api/workspace/restore', {
      method: 'POST',
      body: JSON.stringify(payload),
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
  recordAttendance: (body: Record<string, unknown>) =>
    request<AttendanceRecord>('/api/workspace/hr/attendance', {
      method: 'POST',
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
    request<HrLetter>('/api/workspace/hr/letters', {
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
};
