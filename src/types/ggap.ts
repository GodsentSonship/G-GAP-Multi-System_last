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
  | 'cold_store'
  | 'construction_warehouse'
  | 'sachet_water'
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
  avatarUrl?: string;
  tokenVersion?: number;
  createdAt: string;
}

export type ProductionCostCategory =
  | 'materials'
  | 'labour'
  | 'utilities'
  | 'equipment'
  | 'packaging'
  | 'waste_qa'
  | 'logistics'
  | 'overhead';

export interface ProductionCostSlice {
  name: string;
  percent: number;
  category?: ProductionCostCategory;
  notes?: string;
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
  autoDailyDebtorSms?: boolean;
  dailyDebtorSmsTime?: string;
  debtorSmsScope?: 'all_unpaid' | 'overdue_only';
  dailyDebtorSmsTimezoneOffsetMinutes?: number;
  lastDailyDebtorSmsDate?: string;
  lastDailyDebtorSmsTimeUsed?: string;
  lastDailyDebtorSmsAttemptAt?: string;
  lastDailyDebtorSmsAt?: string;
  lastDailyDebtorSmsSummary?: string;
  debtorSmsScheduleUpdatedAt?: string;
  debtorSmsScheduleUpdatedBy?: string;
  // New accounting year / period greeting SMS & banner settings
  newYearSmsEnabled?: boolean;
  accountingYearStartMonth?: number; // 1-12, default 1 (January)
  accountingYearStartDay?: number; // 1-31, default 1
  newYearSmsSendTime?: string; // HH:mm, default '08:00'
  newYearGreetingWindowDays?: number; // Days to display the greeting interface after start, default 14
  newYearStaffSmsTemplate?: string;
  newYearCustomerSmsTemplate?: string;
  lastNewYearSmsPeriod?: string; // YYYY-MM-DD period start key already dispatched
  lastNewYearSmsAt?: string;
  lastNewYearSmsAttemptAt?: string;
  lastNewYearSmsSummary?: string;
}

export interface WhatsAppGroupContact {
  key: string;
  name: string;
  phone: string;
  group?: BulkSmsAudienceGroup;
}

export interface WhatsAppBroadcastGroupLink {
  id: string;
  name: string;
  inviteUrl?: string;
  audienceGroup?: BulkSmsAudienceGroup | 'all';
  notes?: string;
  contacts?: WhatsAppGroupContact[];
  contactCount?: number;
  createdAt: string;
  updatedAt?: string;
}

export interface WhatsappSessionStatus {
  businessId: string;
  state: 'disconnected' | 'connecting' | 'qr' | 'connected' | 'logged_out' | 'error';
  qrCodeDataUrl?: string | null;
  pairingCode?: string | null;
  linkedPhone?: string;
  linkedName?: string;
  lastConnectedAt?: string;
  lastError?: string;
  hasSavedAuth: boolean;
}

export interface BusinessWhatsappSettings {
  enabled: boolean;
  mode: 'cloud_api' | 'web_qr' | 'broadcast_list';
  businessPhone?: string;
  linkedPhone?: string;
  linkedName?: string;
  lastConnectedAt?: string;
  wabaId?: string;
  phoneNumberId?: string;
  accessToken?: string;
  hasAccessToken?: boolean;
  accessTokenMasked?: string;
  defaultTemplateName?: string;
  defaultTemplateLang?: string;
  broadcastListName?: string;
  linkedBroadcastUrl?: string;
  broadcastLists?: WhatsAppBroadcastGroupLink[];
  lastTestedAt?: string;
  lastTestStatus?: string;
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

export interface BusinessClockTimerSettings {
  enabled: boolean;
  provider: 'zkteco' | 'hikvision' | 'rfid' | 'webhook' | 'kiosk';
  deviceName: string;
  deviceUrl?: string;
  workStartTime: string; // HH:mm e.g. '08:00'
  workEndTime: string; // HH:mm e.g. '17:00'
  graceMinutes: number;
  webhookTokenHash?: string;
  hasWebhookToken?: boolean;
  webhookTokenMasked?: string;
  lastSyncAt?: string;
  lastEventDetail?: string;
}

export interface Business {
  id: string;
  name: string;
  tradingName: string;
  logoUrl?: string;
  signatureUrl?: string;
  stampUrl?: string;
  signatoryName?: string;
  signatoryTitle?: string;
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
  /** CEO-designated bank account dedicated to saving employee salaries from daily sales */
  salaryReserveBankAccountId?: string;
  debtLimit: number;
  smsSettings?: BusinessSmsSettings;
  whatsappSettings?: BusinessWhatsappSettings;
  paymentSettings?: BusinessPaymentSettings;
  taxSettings?: BusinessTaxSettings;
  clockTimerSettings?: BusinessClockTimerSettings;
  createdAt: string;
}

export interface CustomTaxRule {
  id: string;
  name: string;
  rate: number;            // percentage e.g. 5, 12.5, 2.5
  active: boolean;
  applyByDefault?: boolean; // auto-selected on new invoices (defaults to true)
}

export interface AppliedCustomTax {
  id: string;
  name: string;
  rate: number;
  amount: number;
}

export interface BusinessTaxSettings {
  leviesEnabled: boolean; // NHIL + GETFund + COVID-19
  nhilRate: number;       // default 2.5%
  getfundRate: number;    // default 2.5%
  covidRate: number;      // default 1.0%
  vatEnabled: boolean;    // default false
  vatRate: number;        // default 15.0%
  customTaxes?: CustomTaxRule[];
  /** When false, SSNIT deductions/accruals are muted until company SSNIT registration is complete. */
  ssnitEnabled?: boolean;
  /** Employer SSNIT registration number once registered. */
  ssnitRegistrationNumber?: string;
  /** YYYY-MM month from which SSNIT deductions/payments begin. */
  ssnitStartMonth?: string;
  /** Optional note explaining why SSNIT is currently muted/paused. */
  ssnitMutedReason?: string;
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

export type BlacklistReasonType = 'unpaid_job' | 'misconduct' | 'fraud_chargeback' | 'other';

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
  /** Unapplied overpayment credit available to deduct from future invoices */
  creditBalance?: number;
  isBlacklisted?: boolean;
  blacklistReasonType?: BlacklistReasonType;
  blacklistReason?: string;
  blacklistedAt?: string;
  blacklistedBy?: string;
  createdAt?: string;
}

export interface CustomerCreditEntry {
  id: string;
  businessId: string;
  customerId: string;
  customerName: string;
  type: 'overpayment' | 'upfront_deposit' | 'applied_to_invoice' | 'adjustment' | 'reversal';
  amount: number;
  invoiceId?: string;
  invoiceNumber?: string;
  paymentId?: string;
  receiptNumber?: string;
  paymentMethod?: 'cash' | 'mobile_money' | 'bank_transfer' | 'card';
  moneyAccountId?: string;
  moneyAccountName?: string;
  reference?: string;
  reversed?: boolean;
  entryDate: string;
  notes: string;
  recordedBy?: string;
  createdAt: string;
}

export interface Supplier {
  id: string;
  businessId: string;
  name: string;
  contactPerson: string;
  phone: string;
  momoNumber?: string;
  momoNetwork?: string;
  paymentAccountName?: string;
  email: string;
  address: string;
  category: string;
}

export interface SupplierPayment {
  id: string;
  businessId: string;
  supplierId: string;
  supplierName: string;
  momoNumber: string;
  paymentAccountName: string;
  amount: number;
  paymentDate: string;
  paidAt: string;
  reference: string;
  itemsExpected: string;
  expenseId: string;
  moneyAccountId: string;
  ussdCode: string;
  receiveAlertAt: string;
  inventoryReceived: boolean;
  receivedAt?: string;
  receivedBy?: string;
  receivedNotes?: string;
  recordedBy: string;
}

export type CatalogCategory =
  | 'Large Format Printing'
  | 'Labels'
  | 'General Printing'
  | 'Customization'
  | 'Frames'
  | 'Publications'
  | 'Others'
  | (string & {});

export interface CatalogCategoryDefinition {
  id: string;
  businessId: string;
  name: string;
  subCategories: string[];
  createdBy?: string;
  createdAt?: string;
}

export type LargeFormatMaterial = 'banner' | 'sav';
export type LargeFormatSubCategory = 'labels' | 'banner' | 'sav';
export type DimensionUnit = 'ft' | 'inches';

export interface CatalogItem {
  id: string;
  businessId: string;
  code: string;
  name: string;
  category?: CatalogCategory;
  /** Built-in pricing sub-category for Large Format Printing: labels, banner (flexy), or sav (sticker) */
  subCategory?: LargeFormatSubCategory;
  /** Optional custom CEO-created sub-category label (works for any built-in or custom category) */
  customSubCategory?: string;
  kind: 'service' | 'product';
  unit: string;
  unitPrice: number;
  /** Separate Designer rate (applicable only to Large Format Printing items) */
  designerUnitPrice?: number;
  /** Non-Designer price per sq.ft (applicable only to Large Format Printing items) */
  pricePerSqft?: number;
  /** Designer price per sq.ft (applicable only to Large Format Printing items) */
  designerPricePerSqft?: number;
  /** Material: banner (flexy) or sav (Labels & SAV use sav) */
  material?: LargeFormatMaterial;
  /** Dimensions (length x breadth) for Large Format Printing */
  length?: number;
  breadth?: number;
  dimensionUnit?: DimensionUnit;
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
  discountType?: 'flat' | 'percent';
  discountValue?: number;
  discountTotal?: number;
  applyTaxes?: boolean;
  taxAmount: number;
  leviesApplied?: boolean;
  vatApplied?: boolean;
  nhilRate?: number;
  getfundRate?: number;
  covidRate?: number;
  vatRate?: number;
  nhilAmount?: number;
  getfundAmount?: number;
  covidAmount?: number;
  vatAmount?: number;
  customTaxes?: AppliedCustomTax[];
  total: number;
  /** Customer account credit deducted from stated invoice total before bill payable */
  creditApplied?: number;
  paidAmount: number;
  status: 'draft' | 'sent' | 'partial' | 'paid' | 'overdue' | 'written_off';
  writtenOffAmount?: number;
  writtenOffAt?: string;
  writtenOffBy?: string;
  writeOffReason?: string;
  writtenOffCustomerPhone?: string;
  /** Cumulative payments recovered later against a written-off debt */
  recoveredAmount?: number;
  recoveredAt?: string;
  recoveredBy?: string;
  qrToken?: string;
  reviewToken?: string;
  lastDebtorSmsDate?: string;
  isOpeningBalance?: boolean;
  sourceSystem?: string;
  convertedFromQuoteId?: string;
  convertedFromQuoteNumber?: string;
  notes: string;
  createdAt: string;
  updatedAt?: string;
  updatedBy?: string;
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
  discountType?: 'flat' | 'percent';
  discountValue?: number;
  discountTotal?: number;
  applyTaxes?: boolean;
  taxAmount?: number;
  leviesApplied?: boolean;
  vatApplied?: boolean;
  nhilRate?: number;
  getfundRate?: number;
  covidRate?: number;
  vatRate?: number;
  nhilAmount?: number;
  getfundAmount?: number;
  covidAmount?: number;
  vatAmount?: number;
  customTaxes?: AppliedCustomTax[];
  total: number;
  status: 'draft' | 'sent' | 'accepted' | 'declined' | 'converted';
  convertedInvoiceId?: string;
  convertedInvoiceNumber?: string;
  respondedAt?: string;
  customerResponseNote?: string;
  smsSentAt?: string;
  whatsappSentAt?: string;
  notes: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface PriceSampleAddons {
  labels?: number;
  banner?: number;
  sav?: number;
  other?: number;
}

export interface PriceSampleItem {
  itemId: string | null;
  code?: string;
  name: string;
  category?: string;
  subCategory?: LargeFormatSubCategory;
  unit: string;
  baseUnitPrice?: number;
  unitPrice: number;
  designerUnitPrice?: number;
  notes?: string;
}

export interface PriceSampleList {
  id: string;
  businessId: string;
  sampleNumber: string;
  title: string;
  customerId: string;
  customerName: string;
  customerPhone?: string;
  pricingTier: 'standard' | 'designer';
  subCategoryAddons?: PriceSampleAddons;
  items: PriceSampleItem[];
  notes: string;
  status: 'draft' | 'sent';
  smsSentAt?: string;
  whatsappSentAt?: string;
  createdBy: string;
  createdAt: string;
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
  /** Portion of payment applied directly to the target invoice / written-off debt */
  appliedAmount?: number;
  /** Excess portion credited to the customer's account balance */
  creditedAmount?: number;
  /** True when payment recovers a previously written-off debt */
  isDebtRecovery?: boolean;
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
  baseAmount?: number;
  taxAmount?: number;
  leviesApplied?: boolean;
  vatApplied?: boolean;
  nhilRate?: number;
  getfundRate?: number;
  covidRate?: number;
  vatRate?: number;
  nhilAmount?: number;
  getfundAmount?: number;
  covidAmount?: number;
  vatAmount?: number;
  quotedAmount: number;
  dueDate: string;
  assignedEmployeeId: string | null;
  assignedEmployeeName: string;
  invoiceId?: string | null;
  invoiceNumber?: string | null;
  createdByName?: string;
  pickupSmsSentAt?: string;
  pickupChoiceToken?: string;
  fulfillmentChoice?: 'pickup' | 'delivery';
  fulfillmentChosenAt?: string;
  deliveryLocation?: string;
  deliveryLandmark?: string;
  deliveryPhone?: string;
  deliveryFee?: number;
  riderName?: string;
  riderPhone?: string;
  riderAssignedAt?: string;
  riderAssignedBy?: string;
  riderSmsSentAt?: string;
  parcelReceivedAt?: string;
  parcelReceivedNote?: string;
  stageUpdatedAt?: string;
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
  supplierId?: string;
  supplierName: string;
  supplierPhone?: string;
  isUnknownSupplier?: boolean;
  orderDate: string;
  itemsSummary: string;
  totalAmount: number;
  paymentMethod?: 'cash' | 'mobile_money' | 'bank_transfer';
  moneyAccountId?: string;
  expenseId?: string;
  status: 'ordered' | 'received' | 'cancelled';
  updatedAt?: string;
  updatedBy?: string;
}

export interface StockCountItemLine {
  stockItemId: string;
  sku: string;
  name: string;
  unit: string;
  openingQty: number;
  usedQty?: number;
  restockedQty?: number;
  damagedQty?: number;
  expectedQty?: number;
  countedQty: number;
  variance: number;
  unitCost: number;
  note?: string;
}

export interface StockCountRecord {
  id: string;
  businessId: string;
  countDate: string;
  recordedBy: string;
  notes: string;
  lines: StockCountItemLine[];
  totalVarianceValue: number;
  createdAt: string;
}

export type DailyClosingEntryType =
  | 'off_system_sale'
  | 'office_expense'
  | 'personal_expense'
  | 'bank_drawing'
  | 'cash_deposit'
  | 'momo_to_bank'
  | 'bank_to_bank'
  | 'momo_withdrawal'
  | 'cash_to_momo'
  | 'susu';

export type DailyClosingChannel = 'cash' | 'momo' | 'bank';

export interface DailyClosingEntry {
  id: string;
  type: DailyClosingEntryType;
  /** Primary channel: where money entered (off_system_sale) or left (expenses, susu, drawing, cash_deposit, etc.) */
  channel: DailyClosingChannel;
  /** For bank_drawing: 'personal' reduces bank only; 'to_cash' transfers bank -> shop cash */
  drawingPurpose?: 'personal' | 'to_cash';
  /** Optional specific source/bank/money account ID */
  moneyAccountId?: string;
  /** Optional destination account ID (e.g. for momo_to_bank: destination bank account) */
  targetAccountId?: string;
  /** Optional expense category (e.g. Fuel, Printing Paper, Food, Personal) */
  category?: string;
  description: string;
  reference?: string;
  amount: number;
}

export interface DailyClosingBankReconciliation {
  moneyAccountId: string;
  accountName: string;
  openingBalance: number;
  cashIn: number;
  cashOut: number;
  systemIn?: number;
  systemOut?: number;
  expectedClosing: number;
  actualClosing: number;
  variance: number;
  reconciled: boolean;
}

export interface DailyClosingAdjustment {
  id: string;
  channel: DailyClosingChannel;
  moneyAccountId?: string;
  amount: number; // positive adds to channel balance, negative deducts
  reason: string;
  reference: string;
  recordedBy: string;
  createdAt: string;
}

export interface DailyClosingRecord {
  id: string;
  businessId: string;
  closingDate: string;
  /** Optional "Total money received today" reported by user (system + off-system combined) */
  totalMoneyReceivedReported?: number;
  /** Raw account balances before off-system closing adjustments */
  systemExpectedCash?: number;
  systemExpectedMomo?: number;
  systemExpectedBank?: number;
  /** Adjusted expected balances (System + inflows − outflows ± transfers) */
  expectedCash: number;
  actualCash: number;
  expectedMomo: number;
  actualMomo: number;
  expectedBank: number;
  actualBank: number;
  cashVariance: number;
  momoVariance: number;
  bankVariance: number;
  totalReceiptsToday: number;
  totalExpensesToday: number;
  /** Off-system movement totals recorded during closing */
  offSystemCashSales?: number;
  offSystemMomoSales?: number;
  offSystemBankSales?: number;
  offSystemTotalSales?: number;
  officeExpensesTotal?: number;
  personalExpensesTotal?: number;
  bankDrawingsPersonal?: number;
  bankDrawingsToCash?: number;
  cashDepositsToBank?: number;
  momoDepositsToBank?: number;
  momoWithdrawalsToCash?: number;
  cashDepositsToMomo?: number;
  totalBankInflows?: number;
  totalBankOutflows?: number;
  bankReconciled?: boolean;
  bankReconciliations?: DailyClosingBankReconciliation[];
  susuContributionsTotal?: number;
  bankToBankTransfersTotal?: number;
  /** Itemized off-system entries captured during closing */
  entries?: DailyClosingEntry[];
  /** Whether unrecorded entries were posted to money account balances & Expenses ledger */
  postedToAccounts?: boolean;
  stockCountId?: string;
  stockCountSummary?: string;
  notes: string;
  closedBy: string;
  createdAt: string;
  /** Always true once submitted; non-CEO users cannot view or edit locked closings */
  locked?: boolean;
  /** True when server strips financial figures & entries for non-CEO callers */
  redacted?: boolean;
  /** Approval workflow status */
  approvalStatus?: 'pending_review' | 'approved';
  approvedBy?: string;
  approvedAt?: string;
  /** Authorized post-lock adjustment transactions with full audit trail */
  adjustments?: DailyClosingAdjustment[];
  /** Confirmed money left from the previous working day (deducted from today's closing balance) */
  openingCashConfirmed?: number;
  openingCashConfirmationId?: string;
  openingCashConfirmedBy?: string;
  openingCashConfirmedAt?: string;
  closingCashAfterOpeningDeduction?: number;
  /** CEO audit trail when a submitted closing is updated */
  lastEditedBy?: string;
  lastEditedAt?: string;
  editReason?: string;
  /** Automatic employee salary reserve allocation from declared daily sales (labour % + 5%) */
  salaryReserveBankAccountId?: string;
  salaryReserveBankAccountName?: string;
  salaryReserveSalesBase?: number;
  salaryReserveLabourPercent?: number;
  salaryReserveExtraPercent?: number;
  salaryReserveTotalPercent?: number;
  salaryReserveLabourAmount?: number;
  salaryReserveExtraAmount?: number;
  salaryReserveTotalAmount?: number;
}

export interface SalaryReserveTransfer {
  id: string;
  businessId: string;
  fromAccountId: string;
  fromAccountName: string;
  toAccountId: string;
  toAccountName: string;
  amount: number;
  transferDate: string;
  reference?: string;
  notes?: string;
  recordedBy: string;
  createdAt: string;
}

export interface OpeningCashConfirmation {
  id: string;
  businessId: string;
  businessDate: string;
  previousClosingDate?: string;
  previousClosingCash?: number;
  confirmedAmount: number;
  variance?: number;
  notes?: string;
  confirmedBy: string;
  confirmedByUserId: string;
  confirmedAt: string;
  deductedFromClosing?: boolean;
  lastEditedBy?: string;
  lastEditedAt?: string;
}

export interface MoneyAccount {
  id: string;
  businessId: string;
  name: string;
  kind: 'cash' | 'momo' | 'bank';
  accountNumber: string;
  provider: string;
  balance: number;
  notes?: string;
  status?: 'active' | 'inactive';
  updatedAt?: string;
  updatedBy?: string;
}

export interface LedgerAccount {
  id: string;
  businessId: string;
  code: string;
  name: string;
  type: 'asset' | 'liability' | 'equity' | 'income' | 'expense';
  subtype?:
    | 'current_asset'
    | 'fixed_asset'
    | 'contra_asset'
    | 'current_liability'
    | 'long_term_liability'
    | 'equity'
    | 'drawings'
    | 'operating_income'
    | 'cost_of_sales'
    | 'operating_expense';
  description?: string;
  balance: number;
  active?: boolean;
  isSystem?: boolean;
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
  paymentMethod?: 'cash' | 'bank_transfer' | 'mobile_money' | 'credit';
  responsiblePerson?: string;
  receiptUrl?: string;
  receiptFileName?: string;
  approvalStatus?: 'pending' | 'approved' | 'rejected' | 'reversed';
  approvedBy?: string;
  approvedAt?: string;
  rejectedBy?: string;
  rejectedAt?: string;
  rejectionReason?: string;
  reversedAt?: string;
  reversedBy?: string;
  reversalReason?: string;
  reversalJournalId?: string;
  source?: 'manual' | 'supplier_payment' | 'purchase_order' | 'daily_closing' | 'paye_payment' | 'ssnit_payment' | 'supplier_bill_payment';
  sourceId?: string;
  reference?: string;
  recordedBy?: string;
  createdAt: string;
}

export interface SupplierBillPayment {
  id: string;
  amount: number;
  paymentDate: string;
  moneyAccountId: string;
  moneyAccountName: string;
  method: 'cash' | 'bank_transfer' | 'mobile_money';
  reference?: string;
  notes?: string;
  recordedBy: string;
  journalEntryId?: string;
  reversedAt?: string;
  reversedBy?: string;
  reversalReason?: string;
  createdAt: string;
}

export interface SupplierBill {
  id: string;
  businessId: string;
  supplierId?: string;
  supplierName: string;
  invoiceNumber: string;
  description: string;
  accountCode: string;
  billDate: string;
  dueDate: string;
  totalAmount: number;
  paidAmount: number;
  status: 'unpaid' | 'partial' | 'paid' | 'reversed';
  payments: SupplierBillPayment[];
  notes?: string;
  recordedBy: string;
  journalEntryId?: string;
  reversedAt?: string;
  reversedBy?: string;
  reversalReason?: string;
  createdAt: string;
}

export interface AccountTransfer {
  id: string;
  businessId: string;
  transferNo: string;
  transferDate: string;
  kind: 'transfer' | 'deposit' | 'withdrawal' | 'capital_injection' | 'owner_drawings';
  fromAccountId?: string;
  fromAccountName?: string;
  toAccountId?: string;
  toAccountName?: string;
  amount: number;
  reference?: string;
  description: string;
  recordedBy: string;
  journalEntryId?: string;
  status: 'posted' | 'reversed';
  reversedAt?: string;
  reversedBy?: string;
  reversalReason?: string;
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
  onProbation?: boolean;
  probationEndDate?: string;
  ssnitNumber?: string;
  tinNumber?: string;
  clockPin?: string;
  ghanaCardNumber?: string;
  passportPhotoUrl?: string;
  dateOfBirth?: string;
  gender?: string;
  maritalStatus?: string;
  nationality?: string;
  hometown?: string;
  residentialAddress?: string;
  region?: string;
  district?: string;
  ghanaPostGps?: string;
  languagesSpoken?: string;
  payoutMethod: 'momo' | 'bank';
  momoNetwork: string;
  momoNumber: string;
  momoAccountName?: string;
  bankName: string;
  bankBranch?: string;
  bankAccount: string;
  bankAccountName?: string;
  highestQualification?: string;
  institution?: string;
  yearCompleted?: string;
  previousExperience?: string;
  skills?: string;
  emergencyContactName?: string;
  emergencyContactRelation?: string;
  emergencyContactPhone?: string;
  emergencyContactAddress?: string;
  guarantorName?: string;
  guarantorRelation?: string;
  guarantorPhone?: string;
  guarantorAddress?: string;
  onboardingCompletedAt?: string;
  savingsDeduction?: number;
  savingsBalance: number;
  loanBalance: number;
  status: 'active' | 'on_leave' | 'inactive';
}

export interface PayItem {
  id: string;
  businessId: string;
  name: string;
  kind: 'allowance' | 'deduction';
  basis: 'fixed' | 'percent_basic';
  value: number;
  appliesTo: string; // 'all' or employeeId
  appliesToLabel?: string;
  status: 'active' | 'inactive';
  createdAt: string;
}

export interface StaffLoan {
  id: string;
  businessId: string;
  employeeId: string;
  userId?: string | null;
  employeeName: string;
  amount: number;
  months: number;
  monthlyDeduction: number;
  amountRepaid: number;
  balanceRemaining: number;
  reason: string;
  status: 'pending' | 'approved' | 'repaid' | 'declined';
  createdAt: string;
  approvedAt?: string;
}

export interface SavingsWithdrawalRequest {
  id: string;
  businessId: string;
  employeeId: string;
  employeeName: string;
  amount: number;
  reason: string;
  status: 'pending' | 'approved' | 'paid' | 'declined';
  createdAt: string;
}

export interface SavingsDepositRecord {
  id: string;
  businessId: string;
  employeeId: string;
  employeeName: string;
  amount: number;
  date: string;
  bankAccountId: string;
  reference: string;
  createdAt: string;
}

export interface PayrollRun {
  id: string;
  businessId: string;
  voucherNo?: string;
  monthLabel: string;
  runDate: string;
  staffCount: number;
  totalGross: number;
  totalSsnitEmployee: number;
  totalSsnitEmployer: number;
  totalPaye: number;
  totalSavings?: number;
  totalNet: number;
  savingsCredited?: boolean;
  paidDate?: string;
  paidBy?: string;
  salarySmsSent?: boolean;
  salarySmsSentAt?: string;
  payeStatus?: 'unpaid' | 'partial' | 'paid';
  payePaidAmount?: number;
  payePaidDate?: string;
  payePaymentRef?: string;
  payePaidBy?: string;
  ssnitStatus?: 'unpaid' | 'partial' | 'paid';
  ssnitPaidAmount?: number;
  ssnitPaidDate?: string;
  ssnitPaymentRef?: string;
  ssnitPaidBy?: string;
  status: 'draft' | 'approved' | 'paid';
  items: {
    employeeId: string;
    fullName: string;
    staffNumber: string;
    jobTitle?: string;
    ssnitNumber?: string;
    basicSalary?: number;
    allowances?: number;
    payoutMethod?: 'momo' | 'bank';
    payoutAccount?: string;
    onProbation?: boolean;
    gross: number;
    ssnitEmployee: number;
    ssnitEmployer: number;
    paye: number;
    employeeSavings?: number;
    loanDeduction?: number;
    otherDeductions?: number;
    netPay: number;
    daysWorked?: number;
    daysLate?: number;
    daysAbsent?: number;
    earningsBreakdown?: Array<{
      label: string;
      amount: number;
      hours?: number;
      rate?: number;
    }>;
    deductionsBreakdown?: Array<{
      label: string;
      amount: number;
    }>;
  }[];
}

export interface PayePaymentRecord {
  id: string;
  businessId: string;
  payrollRunId?: string;
  periodLabel: string;
  amount: number;
  paymentDate: string;
  paymentMethod: 'bank_transfer' | 'momo' | 'cash' | 'cheque';
  moneyAccountId: string;
  moneyAccountName?: string;
  reference: string;
  notes?: string;
  expenseId?: string;
  journalEntryId?: string;
  journalEntryNo?: string;
  recordedById: string;
  recordedByName: string;
  createdAt: string;
}

export interface SsnitPaymentRecord {
  id: string;
  businessId: string;
  payrollRunId?: string;
  periodLabel: string;
  employeeSsnit: number;
  employerSsnit: number;
  totalAmount: number;
  eligibleStaffCount: number;
  probationExcludedCount: number;
  paymentDate: string;
  paymentMethod: 'bank_transfer' | 'momo' | 'cash' | 'cheque';
  moneyAccountId: string;
  moneyAccountName?: string;
  reference: string;
  notes?: string;
  expenseId?: string;
  journalEntryId?: string;
  journalEntryNo?: string;
  recordedById: string;
  recordedByName: string;
  createdAt: string;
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
  branchId?: string | null;
  branchName?: string;
  department: string;
  location: string;
  employmentType: string;
  summary: string;
  requirements: string;
  closingDate: string;
  expiry_date?: string;
  proposedSalary?: number;
  salaryMin?: number;
  salaryMax?: number;
  slots?: number;
  status?: 'open' | 'draft' | 'closed';
  cvRequirement?: 'none' | 'optional' | 'required';
  published: boolean;
}

export interface DefaultStaffLoginInfo {
  email: string;
  temporaryPassword?: string;
  created: boolean;
  role: UserRoleCode;
  note: string;
}

export type JobApplicationStatus =
  | 'submitted'
  | 'shortlisted'
  | 'interview'
  | 'offer'
  | 'hired'
  | 'declined';

export interface JobApplication {
  id: string;
  vacancyId: string;
  vacancyTitle: string;
  fullName: string;
  phone: string;
  email: string;
  qualifications: string;
  coverNote: string;
  status: JobApplicationStatus;
  reviewed?: boolean;
  rating?: number;
  expectedSalary?: number;
  offeredSalary?: number;
  employeeSavingsDeduction?: number;
  interviewDate?: string;
  interviewTime?: string;
  interviewLocation?: string;
  interviewNotes?: string;
  source?: string;
  residentialAddress?: string;
  ssnitNumber?: string;
  intendedServiceLength?: string;
  passportPhotoUrl?: string;
  cvFileName?: string;
  cvFileData?: string;
  answers?: Record<string, string>;
  questionSnapshot?: { section: string; prompt: string; answer: string }[];
  hiredEmployeeId?: string;
  customOfferSubject?: string;
  customOfferBody?: string;
  customAppointmentSubject?: string;
  customAppointmentBody?: string;
  offerLetterToken?: string;
  appointmentLetterToken?: string;
  letterUpdatedAt?: string;
  letterUpdatedBy?: string;
  submittedAt: string;
}

export interface LetterTemplate {
  id: string;
  businessId: string;
  name: string;
  category: 'offer' | 'appointment' | 'interview' | 'rejection' | 'admission';
  subject: string;
  body: string;
  updatedAt: string;
}

export type FormAnswerType =
  | 'text'
  | 'textarea'
  | 'date'
  | 'number'
  | 'yes_no'
  | 'select'
  | 'multi_select'
  | 'ghana_region'
  | 'ghana_district'
  | 'email'
  | 'phone'
  | 'file';

export interface FormSkipRule {
  id: string;
  whenAnswer: string;
  matchType?: 'equals' | 'includes' | 'not_equals';
  jumpToTarget: string; // 'q:<questionId>' | 'sec:<sectionId>' | 'end'
}

export interface FormQuestionItem {
  id: string;
  prompt: string;
  answerType: FormAnswerType;
  required: boolean;
  options?: string[];
  ghanaianOnly?: boolean;
  skipRules?: FormSkipRule[];
}

export interface FormQuestionSection {
  id: string;
  heading: string;
  note?: string;
  questions: FormQuestionItem[];
}

export interface ApplicationFormConfig {
  id: string;
  businessId: string;
  scope: 'recruitment' | 'apprenticeship';
  isCustomised: boolean;
  sections: FormQuestionSection[];
  updatedAt: string;
}

export interface CustomFormQuestion {
  id: string;
  businessId: string;
  scope: 'recruitment' | 'apprenticeship';
  targetId: string | null;
  prompt: string;
  fieldType: FormAnswerType;
  options?: string[];
  required: boolean;
  active: boolean;
  order: number;
}

export interface ApprenticeshipProgramme {
  id: string;
  businessId: string;
  title: string;
  branchId?: string | null;
  department?: string;
  description: string;
  whatYouWillAcquire?: string;
  requirements: string;
  durationLabel?: string;
  tuitionFee?: number;
  startDate?: string;
  expiry_date?: string;
  formPrice: number;
  freeSlots: number;
  freeSlotsUsed?: number;
  status?: 'published' | 'draft' | 'closed';
  documentRequirement?: 'none' | 'optional' | 'required';
  published: boolean;
}

export interface ApprenticeshipFormVoucher {
  id: string;
  businessId: string;
  programmeId: string;
  programmeTitle: string;
  serialNumber: string;
  pinCode: string;
  buyerName: string;
  buyerPhone: string;
  buyerEmail: string;
  amount: number;
  currency: string;
  source: 'paystack' | 'office';
  paymentReference?: string;
  issuedBy?: string;
  smsSent?: boolean;
  status: 'unused' | 'used';
  usedAt?: string;
  usedByApplicationId?: string;
  usedByName?: string;
  createdAt: string;
}

export type ApprenticeshipStatus =
  | 'pending'
  | 'admitted'
  | 'in_training'
  | 'waitlisted'
  | 'graduated'
  | 'declined';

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
  status: ApprenticeshipStatus;
  paymentStatus?: 'unpaid' | 'verified' | 'voucher';
  paymentAmount?: number;
  paymentRef?: string;
  voucherSerial?: string;
  paidAt?: string;
  trainingProgress?: number;
  trainingModule?: string;
  mentorName?: string;
  startDate?: string;
  graduationDate?: string;
  notes?: string;
  passportPhotoUrl?: string;
  lastSchoolAttended?: string;
  deliveryChoice?: string;
  documentFileName?: string;
  answers?: Record<string, string>;
  questionSnapshot?: { section: string; prompt: string; answer: string }[];
  employeeId?: string;
  submittedAt: string;
}

export type InquiryContactChannel = 'whatsapp' | 'call' | 'sms';
export type InquiryReplyChannel = 'whatsapp' | 'call' | 'sms' | 'email' | 'manual';

export interface PublicInquiry {
  id: string;
  name: string;
  phone: string;
  email: string;
  subject: string;
  message: string;
  onWhatsapp?: boolean;
  preferredChannel?: InquiryContactChannel;
  status: 'new' | 'replied';
  repliedVia?: InquiryReplyChannel;
  repliedAt?: string;
  repliedBy?: string;
  followUpNotes?: string;
  createdAt: string;
}

export interface BoardMember {
  id: string;
  name: string;
  role: string;
  bio: string;
  photoUrl?: string;
  email?: string;
}

export interface WebsitePillar {
  num: string;
  title: string;
  description: string;
  linkLabel: string;
  linkTo: string;
}

export interface WebsiteStat {
  value: string;
  label: string;
  detail: string;
}

export interface WebsiteValueItem {
  title: string;
  description: string;
}

export interface WebsiteAdvert {
  id: string;
  title: string;
  category: string;
  summary: string;
  priceNote?: string;
  ctaLabel: string;
  ctaLink: string;
  imageUrl?: string;
  active: boolean;
}

export interface WebsiteContentConfig {
  frontPage: {
    heroHeadline: string;
    heroPrimaryCtaLabel: string;
    heroPrimaryCtaPath: string;
    heroSecondaryCtaLabel: string;
    heroSecondaryCtaPath: string;
    heroImageUrl: string;
    pillars: WebsitePillar[];
    purposeEyebrow: string;
    purposeHeadline: string;
    purposeBody: string;
    purposeCtaLabel: string;
    purposeImageUrl: string;
    stats: WebsiteStat[];
    opportunitiesEyebrow: string;
    opportunitiesHeadline: string;
    opportunitiesBody: string;
    opportunitiesPrimaryLabel: string;
    opportunitiesSecondaryLabel: string;
    businessesEyebrow: string;
    businessesHeadline: string;
    businessesSubtext: string;
  };
  aboutPage: {
    eyebrow: string;
    title: string;
    description: string;
    storyEyebrow: string;
    storyHeadline: string;
    storyBody: string;
    storyImageUrl: string;
    missionTitle: string;
    missionBody: string;
    visionTitle: string;
    visionBody: string;
    valuesHeadline: string;
    values: WebsiteValueItem[];
    businessesEyebrow: string;
    businessesTitle: string;
  };
  boardPage: {
    eyebrow: string;
    title: string;
    description: string;
    introHeadline: string;
    introBody: string;
    governanceNote: string;
  };
  contactPage: {
    eyebrow: string;
    title: string;
    description: string;
    formHeading: string;
    formDescription: string;
    officeEyebrow: string;
    officeHeading: string;
    officeDescription: string;
    workingHours: string;
    whatsappGreeting: string;
  };
  vacanciesPage: {
    eyebrow: string;
    title: string;
    description: string;
    openingsHeading: string;
    openingsNote: string;
    emptyTitle: string;
    emptyDescription: string;
    apprenticeshipCallout: string;
  };
  apprenticeshipPage: {
    eyebrow: string;
    title: string;
    description: string;
    heroImageUrl: string;
    overviewEyebrow: string;
    overviewHeading: string;
    overviewDescription: string;
    highlights: WebsiteValueItem[];
  };
  advertisementPage: {
    eyebrow: string;
    title: string;
    description: string;
    showcaseEyebrow: string;
    showcaseHeadline: string;
    showcaseBody: string;
    showcaseImageUrl: string;
    adverts: WebsiteAdvert[];
  };
  locationPage: {
    eyebrow: string;
    title: string;
    description: string;
    hqEyebrow: string;
    hqTitle: string;
    directionsNote: string;
    landmarks: string;
    openingHours: string;
    mapUrl: string;
  };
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

export interface LoanRepaymentPeriod {
  periodKey: string;
  label: string;
  dueDate?: string;
  amount: number;
  moneyAccountId: string;
  moneyAccountName: string;
  paymentDate: string;
  paidAt: string;
  recordedBy: string;
  reference?: string;
  notes?: string;
}

export interface BusinessLoan {
  id: string;
  businessId: string;
  lender: string;
  loanType?: 'working_capital' | 'equipment' | 'expansion' | 'emergency' | 'overdraft' | 'other';
  principal: number;
  interestRate: number;
  tenureMonths?: number;
  balanceRemaining: number;
  monthlyInstallment: number;
  applicationDate?: string;
  disbursementDate?: string;
  repaymentStartDate?: string;
  dueDate: string;
  purpose?: string;
  collateral?: string;
  guarantorName?: string;
  guarantorPhone?: string;
  disbursementAccountId?: string;
  approvalStatus?: 'pending' | 'approved' | 'declined' | 'disbursed';
  requestedBy?: string;
  createdAt?: string;
  lastEditedBy?: string;
  lastEditedAt?: string;
  status: 'active' | 'settled';
  repayments?: LoanRepaymentPeriod[];
}

export type InsurancePolicyType =
  | 'life'
  | 'health'
  | 'education'
  | 'motor'
  | 'home_property'
  | 'funeral'
  | 'investment_savings'
  | 'other';

export type InsuranceRelationship =
  | 'self'
  | 'spouse'
  | 'child'
  | 'parent'
  | 'sibling'
  | 'other_family'
  | 'business_key_person';

export type InsuranceFrequency = 'monthly' | 'quarterly' | 'semi_annual' | 'annual';

export type InsurancePolicyStatus = 'active' | 'paused' | 'lapsed' | 'matured' | 'cancelled';

export interface InsuranceDeductionRecord {
  id: string;
  periodKey: string;
  label: string;
  dueDate?: string;
  paymentDate: string;
  amount: number;
  moneyAccountId: string;
  moneyAccountName: string;
  mode: 'auto_debit' | 'manual';
  reference?: string;
  notes?: string;
  recordedBy: string;
  recordedAt: string;
}

export interface InsurancePolicy {
  id: string;
  businessId: string;
  policyNumber?: string;
  provider: string;
  policyName: string;
  policyType: InsurancePolicyType;
  insuredPerson: string;
  relationship: InsuranceRelationship;
  beneficiaryName?: string;
  premiumAmount: number;
  sumAssured?: number;
  frequency: InsuranceFrequency;
  debitDay: number;
  moneyAccountId: string;
  autoDeduct: boolean;
  startDate: string;
  nextDebitDate: string;
  maturityDate?: string;
  status: InsurancePolicyStatus;
  notes?: string;
  deductions?: InsuranceDeductionRecord[];
  totalPaid: number;
  createdAt: string;
  createdBy: string;
  lastEditedAt?: string;
  lastEditedBy?: string;
}

export type BulkSmsAudienceGroup = 'customers' | 'debtors' | 'suppliers' | 'employees';

export type BulkSmsCustomerPeriod = 'all' | 'day' | 'week' | 'last_week' | 'month' | 'quarter';

export interface BulkSmsRecipientResult {
  key: string;
  group: BulkSmsAudienceGroup;
  name: string;
  phone: string;
  renderedMessage: string;
  status: 'sent' | 'failed';
  sentVia?: 'sms' | 'whatsapp';
  detail?: string;
  messageId?: string;
  sentAt?: string;
  retryCount?: number;
}

export interface BulkSmsCampaign {
  id: string;
  businessId: string;
  channel?: 'sms' | 'whatsapp';
  dispatchMode?: 'cloud_api' | 'web_qr' | 'broadcast_list';
  linkedBroadcastName?: string;
  linkedBroadcastUrl?: string;
  scope: 'active_business' | 'all_businesses';
  audiences: BulkSmsAudienceGroup[];
  customerPeriod?: BulkSmsCustomerPeriod;
  message: string;
  senderId: string;
  provider: string;
  totalTargets: number;
  sentCount: number;
  failedCount: number;
  skippedNoPhone: number;
  skippedDuplicate: number;
  sentBy: string;
  sentById: string;
  createdAt: string;
  lastResentAt?: string;
  resentBy?: string;
  sampleErrors?: string[];
  recipients?: BulkSmsRecipientResult[];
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

export interface CustomerRewardRange {
  id: string;
  period: 'week' | 'quarter' | 'year';
  label: string;
  minAmount: number;
  maxAmount?: number | null;
  rewardDescription?: string;
  active: boolean;
  updatedAt?: string;
  updatedBy?: string;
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
  logoUrl?: string;
  logoUpdatedAt?: string;
  signatureUrl?: string;
  stampUrl?: string;
  signatoryName?: string;
  signatoryTitle?: string;
  publicAppOrigin?: string;
  customerRewardRanges?: CustomerRewardRange[];
  website?: WebsiteContentConfig;
}

export type WorkspaceAnnouncementTone = 'normal' | 'important' | 'urgent';

export interface WorkspaceAnnouncementItem {
  id: string;
  text: string;
  tone?: WorkspaceAnnouncementTone;
  active: boolean;
  updatedAt: string;
  updatedBy: string;
}

export interface WorkspaceAnnouncementsConfig {
  label: string;
  speed?: 'slow' | 'normal' | 'fast';
  items: WorkspaceAnnouncementItem[];
  updatedAt?: string;
  updatedBy?: string;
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

export interface JournalLine {
  accountCode: string;
  accountName: string;
  debit: number;
  credit: number;
  memo?: string;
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
  lines?: JournalLine[];
  sourceType?:
    | 'manual'
    | 'invoice'
    | 'payment'
    | 'expense'
    | 'payroll'
    | 'closing'
    | 'opening_balance'
    | 'supplier_bill'
    | 'supplier_bill_payment'
    | 'transfer'
    | 'reversal'
    | 'depreciation'
    | 'salary_reserve';
  sourceId?: string;
  closedPeriodId?: string;
  status?: 'posted' | 'reversed';
  reversalOfId?: string;
  reversedById?: string;
  reversedAt?: string;
  reversedBy?: string;
  reversalReason?: string;
  recordedBy: string;
  createdAt: string;
  archivedAt?: string;
  expiresAt?: string;
  archivedBy?: string;
}

export interface RolePermissionConfig {
  [role: string]: {
    sales?: boolean;
    operations?: boolean;
    inventory?: boolean;
    finance?: boolean;
    hr?: boolean;
    reports?: boolean;
    settings?: boolean;
    suppliersPay?: boolean;
    audit?: boolean;
    deleteRecords?: boolean;
    /** Fine-grained per-page/item overrides keyed by normalized route path (e.g. '/sales/invoices'). */
    items?: Record<string, boolean>;
  };
}

/** Separate role/item permission matrices keyed by businessId. */
export type BusinessRolePermissionMap = Record<string, RolePermissionConfig>;

export interface AccountAuditFinding {
  id: string;
  severity: 'critical' | 'warning' | 'info' | 'pass';
  category: string;
  title: string;
  detail: string;
  metric?: string;
  solution: string;
  whyItMatters?: string;
  steps?: string[];
  affectedRecords?: string[];
  actionPath?: string;
  actionLabel?: string;
  fixEffort?: 'urgent' | 'review' | 'quick_fix';
}

export interface AccountAuditReport {
  generatedAt: string;
  businessId: string;
  businessName: string;
  currency?: string;
  periodStart?: string;
  periodEnd?: string;
  executiveSummary?: string;
  healthScore: number;
  summary: {
    critical: number;
    warning: number;
    info: number;
    pass: number;
  };
  findings: AccountAuditFinding[];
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
  source?: 'manual' | 'clock_timer' | 'kiosk';
  deviceId?: string;
  minutesLate?: number;
  hoursWorked?: number;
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
  applicationId?: string;
  token: string;
  letterType: 'offer' | 'appointment' | 'appraisal' | 'warning';
  recipientName: string;
  recipientEmail: string;
  recipientPhone: string;
  roleTitle: string;
  salaryGhs: number;
  employeeSavingsDeduction?: number;
  startDate: string;
  body: string;
  status: 'pending' | 'accepted' | 'accepted_with_conditions' | 'declined' | 'expired';
  conditionText?: string;
  respondedAt?: string;
  expiresAt?: string;
  reopenedAt?: string;
  reviewStatus?: 'pending_review' | 'approved' | 'countered';
  reviewNote?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  conditionHistory?: Array<{
    conditionText: string;
    submittedAt: string;
    reviewNote?: string;
    reviewedBy?: string;
    reviewedAt?: string;
    outcome?: 'approved' | 'countered';
  }>;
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

export interface EmailNotificationLog {
  id: string;
  businessId: string;
  to: string;
  applicantName: string;
  scope: 'recruitment' | 'apprenticeship' | 'auth' | 'payment' | 'staff' | 'system';
  applicationId?: string;
  stage: string;
  subject: string;
  bodyPreview: string;
  status: 'sent' | 'queued_no_provider' | 'failed';
  provider: string;
  messageId?: string;
  attempts?: number;
  retryable?: boolean;
  textBody?: string;
  htmlBody?: string;
  detail: string;
  createdAt: string;
  lastAttemptAt?: string;
}

export type FixedAssetCategory =
  | 'machinery_equipment'
  | 'computers_it'
  | 'vehicles'
  | 'furniture_fixtures'
  | 'buildings_land'
  | 'tools_instruments'
  | 'office_electronics'
  | 'other';

export type AssetDepreciationMethod = 'straight_line' | 'declining_balance' | 'none';

export type AssetCondition = 'excellent' | 'good' | 'fair' | 'needs_repair' | 'retired';

export type AssetStatus = 'active' | 'maintenance' | 'disposed' | 'written_off';

export interface AssetMaintenanceLog {
  id: string;
  date: string;
  type: 'routine_service' | 'repair' | 'inspection' | 'upgrade';
  summary: string;
  cost: number;
  vendor?: string;
  nextServiceDate?: string;
  moneyAccountId?: string;
  recordedBy: string;
  createdAt: string;
}

export interface FixedAsset {
  id: string;
  businessId: string;
  assetTag: string;
  name: string;
  category: FixedAssetCategory;
  description?: string;
  serialNumber?: string;
  brandModel?: string;
  purchaseDate: string;
  purchaseCost: number;
  salvageValue: number;
  usefulLifeYears: number;
  depreciationMethod: AssetDepreciationMethod;
  location: string;
  branchId?: string;
  custodianEmployeeId?: string;
  custodianName?: string;
  supplierVendor?: string;
  moneyAccountId?: string;
  warrantyExpiry?: string;
  insurancePolicy?: string;
  insuranceExpiry?: string;
  nextServiceDate?: string;
  condition: AssetCondition;
  status: AssetStatus;
  disposalDate?: string;
  disposalAmount?: number;
  disposalNotes?: string;
  photoDataUrl?: string;
  maintenanceLogs: AssetMaintenanceLog[];
  notes?: string;
  createdBy: string;
  createdAt: string;
  updatedAt?: string;
  lastEditedBy?: string;
}

// ---------------------------------------------------------------------------
// Sachet Water Production & Distribution Module Types
// ---------------------------------------------------------------------------

export type WaterBatchStatus =
  | 'planned'
  | 'in_progress'
  | 'paused'
  | 'completed'
  | 'quality_inspection'
  | 'approved'
  | 'rejected';

export type WaterInventoryTxType =
  | 'opening'
  | 'purchase'
  | 'receipt'
  | 'production_consumption'
  | 'production_approved'
  | 'sale_deduction'
  | 'return_restock'
  | 'damaged'
  | 'expired'
  | 'supplier_return'
  | 'adjustment'
  | 'stock_count';

export type WaterDeliveryStatus =
  | 'pending'
  | 'ready_for_dispatch'
  | 'dispatched'
  | 'in_transit'
  | 'delivered'
  | 'partially_delivered'
  | 'returned'
  | 'cancelled';

export type WaterReturnStatus = 'pending_inspection' | 'approved_saleable' | 'damaged' | 'rejected';

export interface WaterProductConfig {
  id: string;
  businessId: string;
  name: string;
  sachetSizeMl: number;
  sachetsPerBag: number;
  /** Selling prices can ONLY be set/modified by CEO or Business Manager */
  sellingPrice: number;
  wholesalePrice?: number;
  distributorPrice?: number;
  avgUnitCost: number;
  active: boolean;
  isDefault?: boolean;
  priceUpdatedBy?: string;
  priceUpdatedAt?: string;
  createdAt: string;
}

export interface WaterProductionConsumptionLine {
  stockItemId: string;
  itemName: string;
  unit: string;
  plannedQty?: number;
  actualQty: number;
  unitCost: number;
  totalCost: number;
}

export interface WaterProductionBatch {
  id: string;
  businessId: string;
  batchNumber: string;
  productionDate: string;
  productId: string;
  productName: string;
  sachetSizeMl: number;
  sachetsPerBag: number;
  plannedBags: number;
  plannedSachets: number;
  actualBags: number;
  actualSachets: number;
  damagedBags: number;
  rejectedSachets: number;
  approvedBags: number;
  approvedSachets: number;
  machineId?: string;
  machineName?: string;
  operatorName?: string;
  supervisorName?: string;
  shift: string;
  startTime?: string;
  endTime?: string;
  expectedDurationMins?: number;
  downtimeMins: number;
  downtimeReason?: string;
  filmBatchCode?: string;
  filmConsumed?: number;
  waterConsumedLitres?: number;
  electricityKwh?: number;
  directLabourCost?: number;
  electricityCost?: number;
  fuelCost?: number;
  maintenanceCost?: number;
  otherOverheadCost?: number;
  materialsCost?: number;
  totalBatchCost: number;
  costPerBag: number;
  costPerSachet: number;
  consumptionLines?: WaterProductionConsumptionLine[];
  consumptionDeducted?: boolean;
  transferredToFinishedGoods?: boolean;
  qualityRecordId?: string;
  status: WaterBatchStatus;
  notes?: string;
  operatorComments?: string;
  approvedBy?: string;
  approvedAt?: string;
  createdBy: string;
  createdAt: string;
  updatedAt?: string;
}

export interface WaterInventoryTransaction {
  id: string;
  businessId: string;
  itemKind: 'raw_material' | 'finished_goods';
  itemId: string;
  itemName: string;
  txType: WaterInventoryTxType;
  quantityDelta: number;
  balanceAfter: number;
  unitCost?: number;
  totalValue?: number;
  referenceType?: string;
  referenceId?: string;
  referenceLabel?: string;
  reason?: string;
  recordedBy: string;
  recordedAt: string;
}

export interface WaterFinishedGoodsBalance {
  id: string;
  businessId: string;
  productId: string;
  productName: string;
  sachetSizeMl: number;
  sachetsPerBag: number;
  openingBags: number;
  approvedProductionBags: number;
  saleableReturnsBags: number;
  bagsSold: number;
  bagsDispatched: number;
  damagedBags: number;
  adjustmentBags: number;
  closingBags: number;
  avgUnitCost: number;
  updatedAt: string;
}

export interface WaterQualityLimitsConfig {
  authorityReference?: string;
  phMin?: number;
  phMax?: number;
  turbidityMaxNtu?: number;
  tdsMaxMgL?: number;
  microbialStandard?: string;
  customNotes?: string;
}

export interface WaterQualityRecord {
  id: string;
  businessId: string;
  batchId?: string;
  batchNumber?: string;
  testDate: string;
  sampleStage: 'raw_water' | 'treated_water' | 'finished_batch' | 'uv_filter_check' | 'sanitation';
  phReading?: number;
  turbidityNtu?: number;
  tdsMgL?: number;
  microbialResult?: string;
  uvCheckPassed?: boolean;
  filterReplaced?: boolean;
  filterDetails?: string;
  sanitationCompleted?: boolean;
  labReportUrl?: string;
  labReportName?: string;
  outcome: 'pending' | 'passed' | 'failed';
  rejectionReason?: string;
  inspectedBy: string;
  approvedBy?: string;
  approvedAt?: string;
  notes?: string;
  createdAt: string;
}

export interface WaterDistributor {
  id: string;
  businessId: string;
  customerId: string;
  customerName: string;
  territory: string;
  community?: string;
  district?: string;
  creditLimit: number;
  discountPercent: number;
  commissionPercent: number;
  status: 'active' | 'inactive';
  notes?: string;
  createdAt: string;
}

export interface WaterDeliveryOrder {
  id: string;
  businessId: string;
  deliveryNumber: string;
  invoiceId?: string;
  invoiceNumber?: string;
  customerId?: string;
  customerName: string;
  deliveryLocation: string;
  productId?: string;
  productName?: string;
  quantityDispatchedBags: number;
  quantityDeliveredBags: number;
  returnedBags: number;
  vehicleLabel?: string;
  driverName?: string;
  driverUserId?: string;
  dispatchDate: string;
  expectedDeliveryDate?: string;
  actualDeliveryDate?: string;
  deliveryCharges: number;
  confirmedBy?: string;
  confirmedAt?: string;
  customerSignatureNote?: string;
  status: WaterDeliveryStatus;
  notes?: string;
  createdBy: string;
  createdAt: string;
}

export interface WaterReturnRecord {
  id: string;
  businessId: string;
  deliveryId?: string;
  invoiceId?: string;
  customerName: string;
  productId: string;
  productName: string;
  returnedBags: number;
  saleableBags: number;
  damagedBags: number;
  reason: string;
  status: WaterReturnStatus;
  inspectedBy?: string;
  inspectedAt?: string;
  restockedToFinishedGoods?: boolean;
  notes?: string;
  createdAt: string;
}

export interface WaterMaintenanceLog {
  id: string;
  businessId: string;
  assetId?: string;
  equipmentName: string;
  entryType: 'scheduled_service' | 'fault_report' | 'repair';
  issueSummary: string;
  sparePartsUsed?: string;
  maintenanceCost: number;
  downtimeMins: number;
  serviceDate: string;
  nextServiceDate?: string;
  status: 'open' | 'in_progress' | 'resolved';
  reportedBy: string;
  resolvedBy?: string;
  createdAt: string;
}

export interface WaterSettings {
  businessId: string;
  defaultProductName: string;
  defaultSachetSizeMl: number;
  defaultSachetsPerBag: number;
  dailyProductionTargetBags: number;
  shifts: string[];
  lowStockAlertsEnabled: boolean;
  qcLimits: WaterQualityLimitsConfig;
  updatedBy?: string;
  updatedAt?: string;
}

export type FiscalPeriodType = 'annual' | 'period';
export type FiscalPeriodCloseStatus = 'closed' | 'reopened';

export interface FiscalPeriodAccountSnapshot {
  code: string;
  name: string;
  type: LedgerAccount['type'];
  openingBalance: number;
  debitTotal: number;
  creditTotal: number;
  closingBalance: number;
  broughtForwardBalance: number;
  action: 'carried_forward' | 'closed_to_retained_earnings';
}

export interface FiscalPeriodMoneySnapshot {
  id: string;
  name: string;
  kind: MoneyAccount['kind'];
  provider: string;
  accountNumber: string;
  closingBalance: number;
  broughtForwardBalance: number;
}

export interface FiscalPeriodDebtorSnapshot {
  customerId: string;
  customerName: string;
  phone: string;
  unpaidInvoices: number;
  balance: number;
}

export interface FiscalPeriodSupplierSnapshot {
  supplierId: string;
  supplierName: string;
  phone: string;
  paidAmount: number;
  unreceivedAmount: number;
  balance: number;
}

export interface FiscalPeriodInventorySnapshot {
  id: string;
  name: string;
  sku: string;
  unit: string;
  quantityOnHand: number;
  unitCost: number;
  totalValue: number;
}

export interface FiscalPeriodFixedAssetSnapshot {
  id: string;
  assetTag: string;
  name: string;
  category: string;
  purchaseCost: number;
  accumulatedDepreciation: number;
  netBookValue: number;
  status: string;
}

export interface FiscalPeriodLoanSnapshot {
  id: string;
  lender: string;
  loanType: string;
  principal: number;
  balanceRemaining: number;
  status: string;
}

export interface FiscalPeriodTaxSnapshot {
  payeLiability: number;
  payePaid: number;
  payeOutstanding: number;
  ssnitLiability: number;
  ssnitPaid: number;
  ssnitOutstanding: number;
}

export interface FiscalPeriodFinancialSummary {
  totalRevenue: number;
  totalCollections: number;
  totalExpenses: number;
  totalPurchases: number;
  totalPayrollGross: number;
  totalPayrollNet: number;
  totalPaye: number;
  totalSsnit: number;
  totalBadDebt: number;
  grossProfit: number;
  netProfit: number;
  profitMarginPct: number;
  openingCashBankMomo: number;
  closingCashBankMomo: number;
  totalReceivables: number;
  totalPayables: number;
  totalInventoryValue: number;
  totalFixedAssetsNet: number;
  totalAssets: number;
  totalLoansOutstanding: number;
  totalTaxOutstanding: number;
  totalLiabilities: number;
  totalStaffSavings: number;
  totalStaffLoans: number;
  retainedEarningsBefore: number;
  retainedEarningsAfter: number;
  totalEquity: number;
  invoiceCount: number;
  paymentCount: number;
  expenseCount: number;
  payrollRunCount: number;
  customerCount: number;
  activeEmployeeCount: number;
}

export interface FiscalPeriodClosingRecord {
  id: string;
  reportRef: string;
  businessId: string;
  businessName: string;
  periodType: FiscalPeriodType;
  periodLabel: string;
  startDate: string;
  endDate: string;
  nextPeriodLabel: string;
  nextPeriodStartDate: string;
  status: FiscalPeriodCloseStatus;
  closedAt: string;
  closedBy: string;
  closedByUserId: string;
  notes?: string;
  reopenedAt?: string;
  reopenedBy?: string;
  reopenReason?: string;
  autoPostedJournalsCount: number;
  closingJournalEntryIds: string[];
  openingJournalEntryIds: string[];
  auditReport: AccountAuditReport;
  financialSummary: FiscalPeriodFinancialSummary;
  ledgerSnapshots: FiscalPeriodAccountSnapshot[];
  moneyAccountSnapshots: FiscalPeriodMoneySnapshot[];
  debtorSnapshots: FiscalPeriodDebtorSnapshot[];
  supplierSnapshots: FiscalPeriodSupplierSnapshot[];
  inventorySnapshots: FiscalPeriodInventorySnapshot[];
  fixedAssetSnapshots: FiscalPeriodFixedAssetSnapshot[];
  loanSnapshots: FiscalPeriodLoanSnapshot[];
  taxSnapshots: FiscalPeriodTaxSnapshot;
}

export interface FiscalPeriodClosePreview {
  businessId: string;
  businessName: string;
  periodType: FiscalPeriodType;
  periodLabel: string;
  startDate: string;
  endDate: string;
  nextPeriodLabel: string;
  nextPeriodStartDate: string;
  unpostedCounts: {
    invoices: number;
    payments: number;
    expenses: number;
    payrollRuns: number;
    total: number;
  };
  auditReport: AccountAuditReport;
  financialSummary: FiscalPeriodFinancialSummary;
  ledgerSnapshots: FiscalPeriodAccountSnapshot[];
  moneyAccountSnapshots: FiscalPeriodMoneySnapshot[];
  debtorSnapshots: FiscalPeriodDebtorSnapshot[];
  supplierSnapshots: FiscalPeriodSupplierSnapshot[];
  inventorySnapshots: FiscalPeriodInventorySnapshot[];
  fixedAssetSnapshots: FiscalPeriodFixedAssetSnapshot[];
  loanSnapshots: FiscalPeriodLoanSnapshot[];
  taxSnapshots: FiscalPeriodTaxSnapshot;
}

/* ============================================================================
   DEBTOR CLASSIFICATION & AUTOMATED COMMUNICATION CENTRE
   ============================================================================ */

export type SystemDebtorGroupKey =
  | 'friendly'
  | 'promised'
  | 'overdue'
  | 'long_outstanding'
  | 'critical'
  | 'installment'
  | 'corporate';

export type DebtorGroupKey = SystemDebtorGroupKey | string;

export type DebtorAgeingBucket =
  | 'current_0_30'
  | 'd31_60'
  | 'd61_90'
  | 'd91_120'
  | 'over_120';

export type DebtorFollowUpStatus =
  | 'pending_reminder'
  | 'reminder_sent'
  | 'awaiting_payment'
  | 'payment_promised'
  | 'partially_paid'
  | 'payment_received'
  | 'follow_up_required'
  | 'escalated'
  | 'resolved';

export type DebtorArrangementStatus =
  | 'none'
  | 'promised'
  | 'installment'
  | 'escalated';

export type DebtorCustomerPartyType = 'individual' | 'organization';

export interface DebtorGroupConfig {
  id: string;
  businessId: string;
  key: DebtorGroupKey;
  name: string;
  description: string;
  messageTemplate: string;
  isSystem: boolean;
  sortOrder: number;
  active: boolean;
  minDaysOverdue?: number;
  updatedAt: string;
  updatedBy?: string;
}

/**
 * Overlay metadata linked directly to an existing Customer record (`customerId`).
 * Never duplicates customer records or invoice balances.
 */
export interface DebtorClassificationProfile {
  id: string;
  businessId: string;
  customerId: string;
  /** Manual override set by an administrator. Undefined = automatic classification. */
  manualGroupKey?: DebtorGroupKey | null;
  autoClassified: boolean;
  /** Separate from debtor status so corporate customers can also be overdue or installment. */
  customerPartyType?: DebtorCustomerPartyType;
  /** Separate payment arrangement status. */
  arrangementStatus?: DebtorArrangementStatus;
  agreedInstallmentAmount?: number;
  nextInstallmentDueDate?: string;
  promisedPaymentDate?: string;
  followUpStatus?: DebtorFollowUpStatus;
  missedPromisesCount?: number;
  ignoredRemindersCount?: number;
  notes?: string;
  escalatedAt?: string;
  escalatedBy?: string;
  updatedAt: string;
  updatedBy?: string;
}

export type DebtorCommChannel = 'sms' | 'whatsapp';
export type DebtorCommStatus = 'sent' | 'failed' | 'duplicate_blocked';

export interface DebtorCommunicationLog {
  id: string;
  businessId: string;
  customerId: string;
  customerName: string;
  phone: string;
  debtorGroupKey: DebtorGroupKey;
  debtorGroupName: string;
  channel: DebtorCommChannel;
  invoiceIds: string[];
  invoiceNumbers: string[];
  outstandingBalanceAtSend: number;
  message: string;
  status: DebtorCommStatus;
  deliveryStatus: string;
  provider: string;
  messageId?: string;
  detail: string;
  dedupeKey: string;
  resentFromId?: string;
  sentBy: string;
  sentAt: string;
}

export interface DebtorReminderSettings {
  businessId: string;
  duplicateCooldownHours: number;
  longOutstandingDays: number;
  criticalMissedPromisesThreshold: number;
  autoRemindersEnabled: boolean;
  updatedAt: string;
  updatedBy?: string;
}




