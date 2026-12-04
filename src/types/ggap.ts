export type UserRoleCode =
  | 'ceo'
  | 'business_manager'
  | 'branch_manager'
  | 'hr_manager'
  | 'accountant'
  | 'account_officer'
  | 'sales_officer'
  | 'cashier'
  | 'supervisor'
  | 'staff';

export type IndustryKey =
  | 'printing_press'
  | 'car_wash_base'
  | 'laundry'
  | 'barbering_shop'
  | 'mini_pub_game_centre'
  | 'mobile_money_services'
  | 'farming'
  | 'retail'
  | 'real_estate'
  | 'restaurant'
  | 'construction'
  | 'transport'
  | 'professional_services'
  | 'other';

export interface UserAccount {
  id: string;
  email: string;
  passwordHash: string;
  fullName: string;
  phone: string;
  role: UserRoleCode;
  businessId: string | null;
  branchId: string | null;
  departmentId: string | null;
  active: boolean;
  needsOnboarding: boolean;
  payoutMethod: 'momo' | 'bank';
  momoNetwork: string;
  momoNumber: string;
  bankName: string;
  bankAccount: string;
  bankAccountName: string;
  region: string;
  district: string;
  ghanaPostGps: string;
  createdAt: string;
}

export interface ProductionCostSlice {
  name: string;
  percent: number;
}

export interface BusinessSmsSettings {
  enabled: boolean;
  provider: 'arkesel' | 'hubtel' | 'mnotify' | 'twilio';
  senderId: string;
  apiKey?: string;
  apiKeyHint?: string;
  hasApiKey?: boolean;
  apiKeyMasked?: string;
  lastTestedAt?: string;
  lastTestStatus?: string;
  sendInvoiceAlert: boolean;
  sendPaymentReceiptAlert: boolean;
  sendDebtorReminderAlert: boolean;
  sendJobReadyAlert: boolean;
}

export interface BusinessPaymentSettings {
  acceptCash: boolean;
  acceptMomo: boolean;
  acceptBankTransfer: boolean;
  acceptCard: boolean;
  momoMerchantNetwork: string;
  momoMerchantNumber: string;
  momoAccountName: string;
  bankName: string;
  bankAccountNumber: string;
  bankBranch: string;
  paystackEnabled: boolean;
  paystackPublicKey: string;
  paystackSecretKey?: string;
  hasPaystackSecretKey?: boolean;
  paystackSecretKeyMasked?: string;
  paymentLinkBaseUrl?: string;
  serviceChargePercent?: number;
  serviceChargeFixed?: number;
  acceptPaymentLinks?: boolean;
  lastPaystackTestAt?: string;
  lastPaystackTestStatus?: string;
  momoSalaryEnabled?: boolean;
  momoSalaryProvider?: string;
  momoSalaryAccountName?: string;
  momoSalaryMerchantNumber?: string;
  momoSalaryApiUser?: string;
  momoSalaryApiKey?: string;
  hasMomoSalaryApiKey?: boolean;
  momoSalaryApiKeyMasked?: string;
  lastMomoSalaryTestAt?: string;
  lastMomoSalaryTestStatus?: string;
  invoicePaymentInstructions: string;
  qrAutoReceipt: boolean;
  counterQrToken?: string;
}

export interface Business {
  id: string;
  name: string;
  tradingName: string;
  industry: IndustryKey;
  registrationNumber: string;
  taxId: string;
  phone: string;
  email: string;
  address: string;
  region: string;
  district: string;
  ghanaPostGps: string;
  website: string;
  currency: string;
  financialYearStart: string;
  slogan: string;
  missionStatement: string;
  visionStatement: string;
  description: string;
  status: 'active' | 'inactive' | 'suspended';
  savPricePerSqft: number;
  flexyPricePerSqft: number;
  savPricePerSqftDesigner: number;
  flexyPricePerSqftDesigner: number;
  productionCostPercent: number;
  productionCostBreakdown: ProductionCostSlice[];
  debtLimit: number;
  smsSettings?: BusinessSmsSettings;
  paymentSettings?: BusinessPaymentSettings;
  createdAt: string;
}

export interface Branch {
  id: string;
  businessId: string;
  name: string;
  code: string;
  managerName: string;
  phone: string;
  address: string;
  ghanaPostGps: string;
  status: 'active' | 'inactive';
}

export interface Department {
  id: string;
  businessId: string;
  branchId: string | null;
  name: string;
  code: string;
  headName: string;
  status: 'active' | 'inactive';
}

export interface Customer {
  id: string;
  businessId: string;
  name: string;
  partyType?: 'individual' | 'organization';
  customerType?: string;
  contactPerson?: string;
  phone: string;
  email: string;
  address: string;
  ghanaPostGps?: string;
  debtLimit?: number;
  balance: number;
  createdAt?: string;
}

export interface Supplier {
  id: string;
  businessId: string;
  name: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
  category: string;
}

export interface CatalogItem {
  id: string;
  businessId: string;
  code: string;
  name: string;
  kind: 'service' | 'product';
  unit: string;
  unitPrice: number;
  costPrice: number;
  taxRate: number;
  status: 'active' | 'inactive';
}

export interface InvoiceLine {
  itemId: string | null;
  mode?: 'free_text' | 'catalog';
  description: string;
  quantity: number;
  unitPrice: number;
  discount?: number;
  taxRate?: number;
  material?: 'flexy' | 'sav' | 'paper' | 'other';
  widthFt?: number;
  heightFt?: number;
  total: number;
}

export interface Invoice {
  id: string;
  businessId: string;
  customerId: string;
  customerName: string;
  pricingTier?: 'standard' | 'designer';
  branchId?: string;
  branchName?: string;
  subject?: string;
  jobReference?: string;
  deliveryDate?: string;
  artworkStatus?: string;
  invoiceNumber: string;
  issueDate: string;
  dueDate: string;
  lines: InvoiceLine[];
  subtotal: number;
  discountTotal?: number;
  taxAmount: number;
  total: number;
  paidAmount: number;
  status: 'draft' | 'sent' | 'partial' | 'paid' | 'overdue';
  qrToken?: string;
  reviewToken?: string;
  notes: string;
  createdAt: string;
}

export interface Quotation {
  id: string;
  businessId: string;
  customerId: string;
  customerName: string;
  pricingTier?: 'standard' | 'designer';
  branchId?: string;
  branchName?: string;
  subject?: string;
  jobReference?: string;
  deliveryDate?: string;
  artworkStatus?: string;
  quoteNumber: string;
  quoteDate: string;
  expiryDate: string;
  lines: InvoiceLine[];
  subtotal?: number;
  discountTotal?: number;
  taxAmount?: number;
  total: number;
  status: 'draft' | 'sent' | 'accepted' | 'converted';
  notes: string;
}

export interface Payment {
  id: string;
  businessId: string;
  invoiceId: string;
  invoiceNumber: string;
  customerId: string;
  customerName: string;
  receiptNumber: string;
  paymentDate: string;
  amount: number;
  method: 'cash' | 'mobile_money' | 'bank_transfer' | 'card';
  reference: string;
  notes: string;
  moneyAccountId: string;
  createdAt: string;
}

export type PrintJobStatus = 'new' | 'designing' | 'printing' | 'finishing' | 'ready' | 'delivered' | 'cancelled';

export interface PrintJob {
  id: string;
  businessId: string;
  jobNumber: string;
  title: string;
  customerId: string | null;
  customerName: string;
  material: 'flexy' | 'sav' | 'paper' | 'other';
  widthFt: number;
  heightFt: number;
  quantity: number;
  paperSize: string;
  colors: string;
  isDesignerRate: boolean;
  quotedAmount: number;
  dueDate: string;
  assignedEmployeeId: string | null;
  assignedEmployeeName: string;
  status: PrintJobStatus;
  notes: string;
  createdAt: string;
}

export interface StockItem {
  id: string;
  businessId: string;
  sku: string;
  name: string;
  unit: string;
  quantityOnHand: number;
  reorderLevel: number;
  unitCost: number;
}

export interface PurchaseOrder {
  id: string;
  businessId: string;
  poNumber: string;
  supplierName: string;
  orderDate: string;
  itemsSummary: string;
  totalAmount: number;
  status: 'ordered' | 'received' | 'cancelled';
}

export interface MoneyAccount {
  id: string;
  businessId: string;
  name: string;
  kind: 'cash' | 'momo' | 'bank';
  accountNumber: string;
  provider: string;
  balance: number;
}

export interface LedgerAccount {
  id: string;
  businessId: string;
  code: string;
  name: string;
  type: 'asset' | 'liability' | 'equity' | 'income' | 'expense';
  balance: number;
}

export interface ExpenseRecord {
  id: string;
  businessId: string;
  date: string;
  category: string;
  description: string;
  amount: number;
  accountCode: string;
  moneyAccountId: string;
  vendor: string;
  createdAt: string;
}

export interface Employee {
  id: string;
  businessId: string;
  userId: string | null;
  staffNumber: string;
  fullName: string;
  phone: string;
  email: string;
  jobTitle: string;
  employmentType: 'full_time' | 'part_time' | 'apprentice';
  hireDate: string;
  basicSalary: number;
  allowances: number;
  ssnitMember: boolean;
  payoutMethod: 'momo' | 'bank';
  momoNetwork: string;
  momoNumber: string;
  bankName: string;
  bankAccount: string;
  savingsBalance: number;
  loanBalance: number;
  status: 'active' | 'on_leave' | 'inactive';
}

export interface PayrollRun {
  id: string;
  businessId: string;
  monthLabel: string;
  runDate: string;
  staffCount: number;
  totalGross: number;
  totalSsnitEmployee: number;
  totalSsnitEmployer: number;
  totalPaye: number;
  totalNet: number;
  status: 'draft' | 'approved' | 'paid';
  items: {
    employeeId: string;
    fullName: string;
    staffNumber: string;
    gross: number;
    ssnitEmployee: number;
    ssnitEmployer: number;
    paye: number;
    netPay: number;
  }[];
}

export interface ServiceReview {
  id: string;
  businessId: string;
  invoiceId: string;
  invoiceNumber: string;
  customerName: string;
  serviceRating: number;
  qualityRating: number;
  timelinessRating: number;
  comments: string;
  submittedAt: string;
}

export interface Vacancy {
  id: string;
  businessId: string;
  title: string;
  department: string;
  location: string;
  employmentType: string;
  summary: string;
  requirements: string;
  closingDate: string;
  published: boolean;
}

export interface JobApplication {
  id: string;
  vacancyId: string;
  vacancyTitle: string;
  fullName: string;
  phone: string;
  email: string;
  qualifications: string;
  coverNote: string;
  status: 'submitted' | 'shortlisted' | 'interview' | 'hired' | 'declined';
  submittedAt: string;
}

export interface ApprenticeshipProgramme {
  id: string;
  businessId: string;
  title: string;
  description: string;
  requirements: string;
  formPrice: number;
  freeSlots: number;
  published: boolean;
}

export interface ApprenticeshipApplication {
  id: string;
  programmeId: string;
  programmeTitle: string;
  accessCode: string;
  fullName: string;
  phone: string;
  email: string;
  guardianPhone: string;
  address: string;
  status: 'pending' | 'admitted' | 'waitlisted';
  submittedAt: string;
}

export interface PublicInquiry {
  id: string;
  name: string;
  phone: string;
  email: string;
  subject: string;
  message: string;
  status: 'new' | 'replied';
  createdAt: string;
}

export interface BoardMember {
  id: string;
  name: string;
  role: string;
  bio: string;
}

export interface MomoDailyBalance {
  id: string;
  businessId: string;
  date: string;
  network: 'MTN MoMo' | 'Telecel Cash' | 'AT Money';
  openingCash: number;
  openingFloat: number;
  closingCash: number;
  closingFloat: number;
  commissionEarned: number;
  recordedBy: string;
}

export interface BusinessLoan {
  id: string;
  businessId: string;
  lender: string;
  principal: number;
  interestRate: number;
  balanceRemaining: number;
  monthlyInstallment: number;
  dueDate: string;
  status: 'active' | 'settled';
}

export interface AuditLogEntry {
  id: string;
  userId: string;
  userName: string;
  action: string;
  entity: string;
  detail: string;
  createdAt: string;
}

export interface GlobalSettings {
  groupName: string;
  tagline: string;
  heroEyebrow: string;
  heroIntro: string;
  sharedPurpose: string;
  footerText: string;
  phone: string;
  email: string;
  address: string;
  ghanaPostGps: string;
}

export interface InvoiceRequest {
  id: string;
  businessId: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  lines: InvoiceLine[];
  total: number;
  notes: string;
  status: 'pending' | 'converted' | 'dismissed';
  convertedInvoiceId?: string;
  createdAt: string;
}

export interface MomoJournalEntry {
  id: string;
  businessId: string;
  entryNo: string;
  entryDate: string;
  category:
    | 'starting_capital'
    | 'added_capital'
    | 'cash_in'
    | 'cash_out'
    | 'send_amount'
    | 'credit_amount'
    | 'commission'
    | 'charge'
    | 'other_income';
  network: 'MTN MoMo' | 'Telecel Cash' | 'AT Money' | 'Cash Vault';
  amount: number;
  description: string;
  recordedBy: string;
  createdAt: string;
}

export interface JournalEntry {
  id: string;
  businessId: string;
  entryNo: string;
  entryDate: string;
  debitAccount: string;
  creditAccount: string;
  amount: number;
  memo: string;
  recordedBy: string;
  createdAt: string;
}

export interface AttendanceRecord {
  id: string;
  businessId: string;
  employeeId: string;
  employeeName: string;
  date: string;
  checkIn: string;
  checkOut: string;
  status: 'present' | 'late' | 'absent' | 'on_leave';
  notes: string;
}

export interface LeaveRequest {
  id: string;
  businessId: string;
  employeeId: string;
  employeeName: string;
  leaveType: 'Annual' | 'Sick' | 'Maternity' | 'Unpaid' | 'Compassionate';
  startDate: string;
  endDate: string;
  reason: string;
  status: 'pending' | 'approved' | 'declined';
  createdAt: string;
}

export interface HrLetter {
  id: string;
  businessId: string;
  token: string;
  letterType: 'offer' | 'appointment' | 'appraisal' | 'warning';
  recipientName: string;
  recipientEmail: string;
  recipientPhone: string;
  roleTitle: string;
  salaryGhs: number;
  startDate: string;
  body: string;
  status: 'pending' | 'accepted' | 'declined';
  respondedAt?: string;
  createdAt: string;
}

export interface ResignationRecord {
  id: string;
  businessId: string;
  employeeId: string;
  employeeName: string;
  noticeDate: string;
  lastWorkingDay: string;
  reason: string;
  status: 'submitted' | 'acknowledged' | 'completed';
}

export interface FreeApprenticeshipGrant {
  id: string;
  programmeId: string;
  programmeTitle: string;
  voucherCode: string;
  recipientName: string;
  recipientPhone: string;
  issuedBy: string;
  redeemed: boolean;
  createdAt: string;
}

