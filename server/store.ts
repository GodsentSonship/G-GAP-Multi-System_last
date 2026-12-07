import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  ApplicationFormConfig,
  ApprenticeshipApplication,
  ApprenticeshipFormVoucher,
  ApprenticeshipProgramme,
  AttendanceRecord,
  AuditLogEntry,
  BoardMember,
  Branch,
  Business,
  BusinessLoan,
  CatalogItem,
  CustomFormQuestion,
  Customer,
  DailyClosingRecord,
  Department,
  EmailNotificationLog,
  FormQuestionSection,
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
  LetterTemplate,
  MomoDailyBalance,
  MomoJournalEntry,
  MoneyAccount,
  PayItem,
  Payment,
  PayrollRun,
  PrintJob,
  PublicInquiry,
  PurchaseOrder,
  Quotation,
  ResignationRecord,
  RolePermissionConfig,
  SavingsDepositRecord,
  SavingsWithdrawalRequest,
  ServiceReview,
  StaffLoan,
  StockCountRecord,
  StockItem,
  Supplier,
  SupplierPayment,
  UserAccount,
  Vacancy,
} from '../src/types/ggap.ts';

export interface DatabaseState {
  settings: GlobalSettings;
  users: UserAccount[];
  boardMembers: BoardMember[];
  businesses: Business[];
  branches: Branch[];
  departments: Department[];
  customers: Customer[];
  suppliers: Supplier[];
  supplierPayments: SupplierPayment[];
  items: CatalogItem[];
  quotations: Quotation[];
  invoices: Invoice[];
  invoiceRequests: InvoiceRequest[];
  payments: Payment[];
  printJobs: PrintJob[];
  stockItems: StockItem[];
  stockCounts: StockCountRecord[];
  dailyClosings: DailyClosingRecord[];
  purchaseOrders: PurchaseOrder[];
  moneyAccounts: MoneyAccount[];
  ledgerAccounts: LedgerAccount[];
  expenses: ExpenseRecord[];
  momoJournal: MomoJournalEntry[];
  journalEntries: JournalEntry[];
  archivedJournalEntries: JournalEntry[];
  employees: Employee[];
  payrollRuns: PayrollRun[];
  payItems?: PayItem[];
  staffLoans?: StaffLoan[];
  savingsWithdrawals?: SavingsWithdrawalRequest[];
  savingsDeposits?: SavingsDepositRecord[];
  savingsBankByBusiness?: Record<string, string>;
  attendanceRecords: AttendanceRecord[];
  leaveRequests: LeaveRequest[];
  hrLetters: HrLetter[];
  resignations: ResignationRecord[];
  serviceReviews: ServiceReview[];
  vacancies: Vacancy[];
  jobApplications: JobApplication[];
  apprenticeshipProgrammes: ApprenticeshipProgramme[];
  apprenticeshipApplications: ApprenticeshipApplication[];
  apprenticeshipVouchers: ApprenticeshipFormVoucher[];
  freeGrants: FreeApprenticeshipGrant[];
  letterTemplates: LetterTemplate[];
  customFormQuestions: CustomFormQuestion[];
  applicationFormConfigs: ApplicationFormConfig[];
  inquiries: PublicInquiry[];
  momoBalances: MomoDailyBalance[];
  businessLoans: BusinessLoan[];
  auditLogs: AuditLogEntry[];
  emailNotifications?: EmailNotificationLog[];
  rolePermissions: RolePermissionConfig;
}

export function getDefaultLetterTemplates(businessId = 'c5c0789e-787a-456c-958e-2a0cb85d1890'): LetterTemplate[] {
  const now = '2026-12-01T09:00:00.000Z';
  return [
    {
      id: 'tpl-interview-default',
      businessId,
      name: 'Interview Invitation',
      category: 'interview',
      subject: 'Interview Invitation — {{job_title}} at {{business_name}}',
      body: `Dear {{candidate_name}},\n\nThank you for applying for the {{job_title}} position at {{business_name}}. We were impressed by your qualifications and would like to invite you for an interview.\n\nDate: {{interview_date}}\nTime: {{interview_time}}\nVenue: {{interview_location}}\n\nPlease bring along copies of your CV, national ID, and relevant certificates. Kindly confirm your attendance by replying or calling our office.\n\nWarm regards,\nManagement, {{business_name}}`,
      updatedAt: now,
    },
    {
      id: 'tpl-offer-default',
      businessId,
      name: 'Conditional Employment Offer',
      category: 'offer',
      subject: 'Offer of Employment — {{job_title}}',
      body: `Dear {{candidate_name}},\n\nFollowing your recent interview, we are pleased to offer you the position of {{job_title}} at {{business_name}}.\n\nMonthly Basic Salary: {{salary}}\nProposed Start Date: {{start_date}}\n\nThis offer is subject to successful verification of your references and signing of our standard employment terms upon reporting. Kindly confirm acceptance within 5 working days.\n\nCongratulations and welcome to the team!\n\nSincerely,\nCEO / Human Resources\n{{business_name}}`,
      updatedAt: now,
    },
    {
      id: 'tpl-appointment-default',
      businessId,
      name: 'Formal Appointment Letter',
      category: 'appointment',
      subject: 'Letter of Appointment — {{job_title}}',
      body: `Dear {{candidate_name}},\n\nWe are delighted to formally appoint you as {{job_title}} with {{business_name}}, effective {{start_date}}.\n\nYour starting monthly remuneration is {{salary}}, subject to statutory SSNIT and PAYE tax regulations in Ghana. Your duties, working hours, and probation terms (3 months) are detailed in our Staff Handbook.\n\nWe wish you a productive and fulfilling career with us.\n\nYours faithfully,\nManagement, {{business_name}}`,
      updatedAt: now,
    },
    {
      id: 'tpl-rejection-default',
      businessId,
      name: 'Polite Application Regret',
      category: 'rejection',
      subject: 'Update on Your Application — {{job_title}}',
      body: `Dear {{candidate_name}},\n\nThank you for taking the time to apply for the {{job_title}} role at {{business_name}}. After careful review, we have decided to move forward with another candidate whose experience more closely matches our current needs.\n\nWe appreciate your interest and will gladly keep your details on file for future openings.\n\nBest wishes,\nHuman Resources, {{business_name}}`,
      updatedAt: now,
    },
  ];
}

export function getDefaultFormQuestions(businessId = 'c5c0789e-787a-456c-958e-2a0cb85d1890'): CustomFormQuestion[] {
  return [
    {
      id: 'q-rec-1',
      businessId,
      scope: 'recruitment',
      targetId: null,
      prompt: 'How many years of relevant work experience do you have?',
      fieldType: 'text',
      required: true,
      active: true,
      order: 1,
    },
    {
      id: 'q-rec-2',
      businessId,
      scope: 'recruitment',
      targetId: null,
      prompt: 'What is your expected monthly salary (GHS)?',
      fieldType: 'number',
      required: false,
      active: true,
      order: 2,
    },
    {
      id: 'q-rec-3',
      businessId,
      scope: 'recruitment',
      targetId: null,
      prompt: 'Are you available to resume immediately if selected?',
      fieldType: 'yes_no',
      required: true,
      active: true,
      order: 3,
    },
    {
      id: 'q-app-1',
      businessId,
      scope: 'apprenticeship',
      targetId: null,
      prompt: 'What is your highest level of education completed?',
      fieldType: 'select',
      options: ['BECE / JHS', 'WASSCE / SHS', 'NVTI / Technical', 'Diploma / HND', 'Other'],
      required: true,
      active: true,
      order: 1,
    },
    {
      id: 'q-app-2',
      businessId,
      scope: 'apprenticeship',
      targetId: null,
      prompt: 'Have you used a computer or design software before?',
      fieldType: 'yes_no',
      required: false,
      active: true,
      order: 2,
    },
    {
      id: 'q-app-3',
      businessId,
      scope: 'apprenticeship',
      targetId: null,
      prompt: 'Why do you want to join this apprenticeship programme?',
      fieldType: 'textarea',
      required: true,
      active: true,
      order: 3,
    },
  ];
}

export function getStandardFormSections(
  scope: 'recruitment' | 'apprenticeship'
): FormQuestionSection[] {
  if (scope === 'apprenticeship') {
    // 6 sections · 24 questions matching reference layout
    return [
      {
        id: 'app-sec-a',
        heading: 'Section A: Personal information',
        note: '',
        questions: [
          { id: 'aq-1', prompt: 'Date of birth', answerType: 'date', required: true },
          { id: 'aq-2', prompt: 'Gender', answerType: 'select', required: true, options: ['Male', 'Female'] },
          { id: 'aq-3', prompt: 'Nationality', answerType: 'text', required: true },
          { id: 'aq-4', prompt: 'Ghana Card / National ID number', answerType: 'text', required: false },
          { id: 'aq-5', prompt: 'Hometown & Region', answerType: 'text', required: true },
        ],
      },
      {
        id: 'app-sec-b',
        heading: 'Section B: Education & background',
        note: 'e.g. If you are still in school, state your current level.',
        questions: [
          {
            id: 'aq-6',
            prompt: 'Highest level of education completed',
            answerType: 'select',
            required: true,
            options: ['BECE / JHS', 'WASSCE / SHS', 'NVTI / Technical', 'Diploma / HND', 'Other'],
          },
          { id: 'aq-7', prompt: 'Year completed last school', answerType: 'number', required: true },
          { id: 'aq-8', prompt: 'Course / programme studied (if any)', answerType: 'text', required: false },
          { id: 'aq-9', prompt: 'Languages spoken fluently', answerType: 'text', required: true },
        ],
      },
      {
        id: 'app-sec-c',
        heading: 'Section C: Skills & interest',
        note: 'e.g. If you have never worked before, write "None".',
        questions: [
          { id: 'aq-10', prompt: 'Have you used a computer before?', answerType: 'yes_no', required: true },
          { id: 'aq-11', prompt: 'Which design or office software have you tried before?', answerType: 'text', required: false },
          { id: 'aq-12', prompt: 'Do you own a laptop or smartphone for practice?', answerType: 'select', required: true, options: ['Laptop & Smartphone', 'Smartphone only', 'Laptop only', 'None'] },
          { id: 'aq-13', prompt: 'Any prior trade or work experience?', answerType: 'textarea', required: false },
        ],
      },
      {
        id: 'app-sec-d',
        heading: 'Section D: Parent / Guardian & sponsor details',
        note: 'Required for all applicants under 25 or sponsored trainees.',
        questions: [
          { id: 'aq-14', prompt: 'Parent / Guardian full name', answerType: 'text', required: true },
          { id: 'aq-15', prompt: 'Relationship to applicant', answerType: 'text', required: true },
          { id: 'aq-16', prompt: 'Guardian occupation', answerType: 'text', required: false },
          { id: 'aq-17', prompt: 'Guardian residential address', answerType: 'text', required: true },
        ],
      },
      {
        id: 'app-sec-e',
        heading: 'Section E: Health & emergency contact',
        note: '',
        questions: [
          { id: 'aq-18', prompt: 'Any medical condition or allergy we should know about?', answerType: 'textarea', required: false },
          { id: 'aq-19', prompt: 'Emergency contact person name', answerType: 'text', required: true },
          { id: 'aq-20', prompt: 'Emergency contact phone number', answerType: 'phone', required: true },
        ],
      },
      {
        id: 'app-sec-f',
        heading: 'Section F: Training schedule & declaration',
        note: '',
        questions: [
          { id: 'aq-21', prompt: 'Preferred training session', answerType: 'select', required: true, options: ['Full-day (Mon–Fri)', 'Morning session', 'Afternoon session', 'Weekend track'] },
          { id: 'aq-22', prompt: 'How did you hear about our apprenticeship?', answerType: 'select', required: true, options: ['Friend / Family', 'Social Media / WhatsApp', 'Walk-in / Banner', 'Radio / Church', 'Website'] },
          { id: 'aq-23', prompt: 'Do you agree to abide by workshop rules and dress code?', answerType: 'yes_no', required: true },
          { id: 'aq-24', prompt: 'I confirm all information supplied is true and complete', answerType: 'yes_no', required: true },
        ],
      },
    ];
  }

  // Recruitment: 6 sections · 23 questions matching reference layout
  return [
    {
      id: 'rec-sec-1',
      heading: 'Personal information',
      note: '',
      questions: [
        { id: 'rq-1', prompt: 'Date of birth', answerType: 'date', required: true },
        { id: 'rq-2', prompt: 'Gender', answerType: 'select', required: true, options: ['Male', 'Female'] },
        { id: 'rq-3', prompt: 'Marital status', answerType: 'select', required: false, options: ['Single', 'Married', 'Other'] },
        { id: 'rq-4', prompt: 'Ghana Card / National ID number', answerType: 'text', required: true },
        { id: 'rq-5', prompt: 'Nationality', answerType: 'text', required: true },
      ],
    },
    {
      id: 'rec-sec-2',
      heading: 'Education & certifications',
      note: 'List your most recent qualification first.',
      questions: [
        {
          id: 'rq-6',
          prompt: 'Highest qualification attained',
          answerType: 'select',
          required: true,
          options: ['BECE / JHS', 'WASSCE / SHS', 'NVTI / Certificate', 'Diploma / HND', 'Bachelor Degree', 'Postgraduate'],
        },
        { id: 'rq-7', prompt: 'Institution attended', answerType: 'text', required: true },
        { id: 'rq-8', prompt: 'Year of graduation', answerType: 'number', required: true },
        { id: 'rq-9', prompt: 'Relevant professional certificates or licences', answerType: 'textarea', required: false },
      ],
    },
    {
      id: 'rec-sec-3',
      heading: 'Employment history',
      note: 'e.g. If you have never worked before, write "None".',
      questions: [
        { id: 'rq-10', prompt: 'Current or most recent employer', answerType: 'text', required: false },
        { id: 'rq-11', prompt: 'Role held & duration', answerType: 'text', required: false },
        { id: 'rq-12', prompt: 'Years of relevant work experience', answerType: 'number', required: true },
        { id: 'rq-13', prompt: 'Reason for leaving previous job', answerType: 'textarea', required: false },
      ],
    },
    {
      id: 'rec-sec-4',
      heading: 'Role skills & technical readiness',
      note: '',
      questions: [
        { id: 'rq-14', prompt: 'Key tools, machines, or software you operate confidently', answerType: 'textarea', required: true },
        { id: 'rq-15', prompt: 'Can you work flexible hours or Saturdays when required?', answerType: 'yes_no', required: true },
        { id: 'rq-16', prompt: 'Do you hold a valid driver’s licence?', answerType: 'yes_no', required: false },
      ],
    },
    {
      id: 'rec-sec-5',
      heading: 'Referees & guarantor',
      note: 'Provide people who can vouch for your character and work ethic.',
      questions: [
        { id: 'rq-17', prompt: 'Referee 1 — Name, occupation & phone number', answerType: 'text', required: true },
        { id: 'rq-18', prompt: 'Referee 2 — Name, occupation & phone number', answerType: 'text', required: false },
        { id: 'rq-19', prompt: 'Guarantor full name & phone number', answerType: 'text', required: true },
        { id: 'rq-20', prompt: 'Emergency contact name & phone number', answerType: 'phone', required: true },
      ],
    },
    {
      id: 'rec-sec-6',
      heading: 'Availability & declaration',
      note: '',
      questions: [
        { id: 'rq-21', prompt: 'Earliest date you can resume work', answerType: 'date', required: true },
        { id: 'rq-22', prompt: 'How did you hear about this vacancy?', answerType: 'select', required: false, options: ['Company Website', 'Staff Referral', 'Social Media / WhatsApp', 'Walk-in', 'Job Board'] },
        { id: 'rq-23', prompt: 'I declare that all details provided in this application are accurate', answerType: 'yes_no', required: true },
      ],
    },
  ];
}

export function getDefaultApplicationFormConfigs(
  businessId = 'c5c0789e-787a-456c-958e-2a0cb85d1890'
): ApplicationFormConfig[] {
  const now = new Date().toISOString();
  return [
    {
      id: `cfg-rec-${businessId}`,
      businessId,
      scope: 'recruitment',
      isCustomised: false,
      sections: getStandardFormSections('recruitment'),
      updatedAt: now,
    },
    {
      id: `cfg-app-${businessId}`,
      businessId,
      scope: 'apprenticeship',
      isCustomised: false,
      sections: getStandardFormSections('apprenticeship'),
      updatedAt: now,
    },
  ];
}

export function getDefaultRolePermissions(): RolePermissionConfig {
  return {
    ceo: { sales: true, operations: true, inventory: true, finance: true, hr: true, reports: true, settings: true, suppliersPay: true, audit: true, deleteRecords: true },
    business_manager: { sales: true, operations: true, inventory: true, finance: true, hr: true, reports: true, settings: true, suppliersPay: true, audit: false, deleteRecords: false },
    branch_manager: { sales: true, operations: true, inventory: true, finance: true, hr: false, reports: true, settings: false, suppliersPay: true, audit: false, deleteRecords: false },
    accountant: { sales: true, operations: false, inventory: true, finance: true, hr: true, reports: true, settings: false, suppliersPay: true, audit: true, deleteRecords: false },
    account_officer: { sales: true, operations: false, inventory: true, finance: true, hr: false, reports: true, settings: false, suppliersPay: false, audit: false, deleteRecords: false },
    hr_manager: { sales: false, operations: false, inventory: false, finance: false, hr: true, reports: true, settings: false, suppliersPay: false, audit: false, deleteRecords: false },
    sales_officer: { sales: true, operations: true, inventory: false, finance: false, hr: false, reports: false, settings: false, suppliersPay: false, audit: false, deleteRecords: false },
    cashier: { sales: true, operations: false, inventory: false, finance: true, hr: false, reports: false, settings: false, suppliersPay: false, audit: false, deleteRecords: false },
    supervisor: { sales: true, operations: true, inventory: true, finance: false, hr: false, reports: false, settings: false, suppliersPay: false, audit: false, deleteRecords: false },
    staff: { sales: true, operations: true, inventory: true, finance: false, hr: false, reports: false, settings: false, suppliersPay: false, audit: false, deleteRecords: false },
  };
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'ggap-db.json');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, key] = stored.split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

const BIZ_PRINTING_ID = 'c5c0789e-787a-456c-958e-2a0cb85d1890';
const BIZ_MOMO_ID = 'b2d0912a-431c-4a12-9d21-6c410f332100';

function createInitialState(): DatabaseState {
  return {
    settings: {
      groupName: "G'GAP Multi-System",
      tagline: 'Connected businesses. Shared purpose. Built in Ghana.',
      heroEyebrow: "Welcome to G'GAP",
      heroIntro:
        'Many businesses. One shared vision. Discover our people, our work, and the opportunities ahead.',
      sharedPurpose: 'Customer satisfaction. Our priority.',
      footerText: 'Connected businesses. Shared purpose. Built in Ghana.',
      phone: '0556804408',
      email: 'godsentbuz@gmail.com',
      address: 'Ekumfi Essarkyir, Central Region, Ghana',
      ghanaPostGps: 'CF-1003-1003',
    },
    users: [
      {
        id: '1fe3a8a9-055b-4281-91ef-a8060ad10971',
        email: 'godsentbuz@gmail.com',
        passwordHash: hashPassword('Alfredget@11'),
        fullName: 'ALFRED PRINCE GADZETI',
        phone: '0556804408',
        role: 'ceo',
        businessId: null,
        branchId: null,
        departmentId: null,
        active: true,
        needsOnboarding: false,
        payoutMethod: 'momo',
        momoNetwork: 'MTN',
        momoNumber: '0556804408',
        bankName: 'CAL Bank Limited',
        bankAccount: '1400005514772',
        bankAccountName: 'Alfred Prince Gadzeti',
        region: 'Central',
        district: 'Ekumfi',
        ghanaPostGps: 'CF-1003-1003',
        createdAt: '2026-11-22T11:46:18.000Z',
      },
      {
        id: 'eff58954-9c34-4dc9-97b3-d9d3826f7cf4',
        email: 'godfredegyir100@gmail.com',
        passwordHash: hashPassword('Godfred@123'),
        fullName: 'GODFRED EGYIR',
        phone: '0248699120',
        role: 'staff',
        businessId: BIZ_PRINTING_ID,
        branchId: null,
        departmentId: null,
        active: true,
        needsOnboarding: false,
        payoutMethod: 'momo',
        momoNetwork: 'MTN',
        momoNumber: '0248699120',
        bankName: '',
        bankAccount: '',
        bankAccountName: '',
        region: 'Central',
        district: 'Ekumfi',
        ghanaPostGps: 'CF-1040-6251',
        createdAt: '2026-12-02T13:11:07.000Z',
      },
    ],
    boardMembers: [
      {
        id: 'bm-1',
        name: 'Alfred Prince Gadzeti',
        role: 'Chief Executive Officer & Managing Director',
        bio: "Founder and executive head of G'GAP Multi-System, overseeing strategic growth, financial governance, and community-centred enterprise across Central Region and Ghana.",
      },
      {
        id: 'bm-2',
        name: 'Godfred Egyir',
        role: 'Head of Print Production & Design',
        bio: 'Leads large-format printing operations, colour quality control, and hands-on apprentice mentorship in graphic design and press operations.',
      },
    ],
    businesses: [
      {
        id: BIZ_PRINTING_ID,
        name: "G'GAP Printing Press",
        tradingName: "G'GAP Printing Press",
        industry: 'printing_press',
        registrationNumber: 'P00920099009',
        taxId: 'P00920099009',
        phone: '0556804408',
        email: 'godsentbuz@gmail.com',
        address: 'EKUMFI ESSARKYIR',
        region: 'Central',
        district: 'Ekumfi District',
        ghanaPostGps: 'CF-1003-1003',
        website: 'https://g-gap-buz.app',
        currency: 'GHS',
        financialYearStart: '2026-01-01',
        slogan: 'Customer Satisfaction our Priority',
        missionStatement:
          'Deliver sharp, timely, and reliable print & design solutions for individuals, churches, schools, and businesses across Central Region.',
        visionStatement:
          'To be the premier multi-service printing and branding hub in Ekumfi and beyond.',
        description:
          'Large-format Flexy & SAV sticker printing, flyers, banners, business cards, stationery, and graphic design training.',
        status: 'active',
        savPricePerSqft: 3.5,
        flexyPricePerSqft: 4.0,
        savPricePerSqftDesigner: 2.6,
        flexyPricePerSqftDesigner: 3.0,
        productionCostPercent: 74,
        productionCostBreakdown: [
          { name: 'Materials & consumables', percent: 25 },
          { name: 'Labour cost', percent: 15 },
          { name: 'Utilities (electricity & water)', percent: 6 },
          { name: 'Machine depreciation', percent: 3 },
          { name: 'Machine maintenance & repairs', percent: 12 },
          { name: 'Rent & premises', percent: 3 },
          { name: 'Transport & delivery', percent: 4 },
          { name: 'Packaging', percent: 0.5 },
          { name: 'Wastage & spoilage', percent: 0.5 },
          { name: 'Administrative overheads', percent: 5 },
        ],
        debtLimit: 200,
        createdAt: '2026-11-22T11:53:26.000Z',
      },
      {
        id: BIZ_MOMO_ID,
        name: "G'GAP Mobile Money & FinHub",
        tradingName: "G'GAP MoMo Agency",
        industry: 'mobile_money_services',
        registrationNumber: 'P00920099014',
        taxId: 'P00920099014',
        phone: '0556804408',
        email: 'godsentbuz@gmail.com',
        address: 'EKUMFI ESSARKYIR JUNCTION',
        region: 'Central',
        district: 'Ekumfi District',
        ghanaPostGps: 'CF-1003-1018',
        website: '',
        currency: 'GHS',
        financialYearStart: '2026-01-01',
        slogan: 'Fast, Trusted Cash & Float Services',
        missionStatement: 'Provide dependable daily cash-in, cash-out, and merchant settlement.',
        visionStatement: 'Accessible community banking services every day.',
        description: 'MTN MoMo, Telecel Cash, and AT Money agency desk with daily float reconciliation.',
        status: 'active',
        savPricePerSqft: 3.5,
        flexyPricePerSqft: 4.0,
        savPricePerSqftDesigner: 2.6,
        flexyPricePerSqftDesigner: 3.0,
        productionCostPercent: 40,
        productionCostBreakdown: [],
        debtLimit: 100,
        createdAt: '2026-11-25T09:00:00.000Z',
      },
    ],
    branches: [
      {
        id: 'br-1',
        businessId: BIZ_PRINTING_ID,
        name: 'Essarkyir Head Press',
        code: 'EKU-01',
        managerName: 'Alfred Prince Gadzeti',
        phone: '0556804408',
        address: 'Ekumfi Essarkyir Main Street',
        ghanaPostGps: 'CF-1003-1003',
        status: 'active',
      },
      {
        id: 'br-2',
        businessId: BIZ_MOMO_ID,
        name: 'Essarkyir Junction Booth',
        code: 'MOMO-01',
        managerName: 'Alfred Prince Gadzeti',
        phone: '0556804408',
        address: 'Ekumfi Essarkyir Junction',
        ghanaPostGps: 'CF-1003-1018',
        status: 'active',
      },
    ],
    departments: [
      {
        id: 'dep-1',
        businessId: BIZ_PRINTING_ID,
        branchId: 'br-1',
        name: 'Design & Large-Format Press',
        code: 'PROD',
        headName: 'Godfred Egyir',
        status: 'active',
      },
      {
        id: 'dep-2',
        businessId: BIZ_PRINTING_ID,
        branchId: 'br-1',
        name: 'Accounts & Client Desk',
        code: 'ACCT',
        headName: 'Alfred Prince Gadzeti',
        status: 'active',
      },
    ],
    customers: [
      {
        id: '9054e583-ac58-431c-a013-50524cbf645c',
        businessId: BIZ_PRINTING_ID,
        name: 'Mr. Emmanuel Acquah',
        partyType: 'individual',
        contactPerson: '',
        phone: '233242389041',
        email: '',
        address: 'Ekumfi Essarkyir',
        balance: 0,
        createdAt: '2026-11-22T12:00:00.000Z',
      },
      {
        id: 'bf60cd65-cfa1-457b-ae40-dd2b3d73da91',
        businessId: BIZ_PRINTING_ID,
        name: 'Bethel Meth. Church',
        partyType: 'organization',
        contactPerson: 'Church Steward',
        phone: '233243270635',
        email: '',
        address: 'Ekumfi',
        balance: 0,
        createdAt: '2026-11-23T10:00:00.000Z',
      },
      {
        id: 'de5d040a-3f7a-4c6e-8d45-cd7a00448b3e',
        businessId: BIZ_PRINTING_ID,
        name: 'Ek. Essuehyia - Sunday School',
        partyType: 'organization',
        contactPerson: 'Superintendent',
        phone: '233248525908',
        email: '',
        address: 'Ekumfi Essuehyia',
        balance: 0,
        createdAt: '2026-11-24T09:30:00.000Z',
      },
      {
        id: '1416dd7f-b6ca-4635-bfc0-3eb80b75d4f5',
        businessId: BIZ_PRINTING_ID,
        name: 'Mr. Peprah Lawrence',
        partyType: 'individual',
        contactPerson: '',
        phone: '233246666878',
        email: '',
        address: 'Mankessim',
        balance: 150,
        createdAt: '2026-11-25T11:00:00.000Z',
      },
      {
        id: 'cust-5',
        businessId: BIZ_PRINTING_ID,
        name: 'Bro. Prince Ayew',
        partyType: 'individual',
        contactPerson: '',
        phone: '233241914182',
        email: '',
        address: 'Ekumfi',
        balance: 190,
        createdAt: '2026-11-26T08:00:00.000Z',
      },
      {
        id: 'cust-6',
        businessId: BIZ_PRINTING_ID,
        name: 'Miss Janifa Nyame',
        partyType: 'individual',
        contactPerson: '',
        phone: '233540905071',
        email: '',
        address: 'Saltpond',
        balance: 0,
        createdAt: '2026-11-28T14:00:00.000Z',
      },
    ],
    suppliers: [
      {
        id: 'sup-1',
        businessId: BIZ_PRINTING_ID,
        name: 'Accra Media & Flexy Depot',
        contactPerson: 'Kwame Boateng',
        phone: '0244112233',
        email: 'sales@accramediadepot.gh',
        address: 'Circle Odawna, Accra',
        momoNumber: '0244112233',
        momoNetwork: 'MTN MoMo',
        paymentAccountName: 'Accra Media & Flexy Depot',
        category: 'Flexy & SAV Rolls',
      },
      {
        id: 'sup-2',
        businessId: BIZ_PRINTING_ID,
        name: 'Cape Coast Ink & Paper Supply',
        contactPerson: 'Esi Mensah',
        phone: '0208776655',
        momoNumber: '0208776655',
        momoNetwork: 'Telecel Cash',
        paymentAccountName: 'Cape Coast Ink Supply Ltd',
        email: 'orders@ccinks.gh',
        address: 'Kotokuraba Road, Cape Coast',
        category: 'Eco-Solvent Inks & A4 Paper',
      },
    ],
    supplierPayments: [],
    items: [
      { id: '81ea8f72-7690-4d15-9f21-b2b2826bbdb8', businessId: BIZ_PRINTING_ID, code: 'PRT-0051', name: 'FLEXY - 3 X 1', kind: 'service', unit: 'piece', unitPrice: 12, costPrice: 8.88, taxRate: 0, status: 'active' },
      { id: 'itm-2', businessId: BIZ_PRINTING_ID, code: 'PRT-0053', name: 'FLEXY - 3 X 2', kind: 'service', unit: 'piece', unitPrice: 24, costPrice: 17.76, taxRate: 0, status: 'active' },
      { id: 'itm-3', businessId: BIZ_PRINTING_ID, code: 'PRT-0055', name: 'FLEXY - 3 X 3', kind: 'service', unit: 'piece', unitPrice: 36, costPrice: 26.64, taxRate: 0, status: 'active' },
      { id: 'itm-4', businessId: BIZ_PRINTING_ID, code: 'PRT-0058', name: 'FLEXY - 3 X 4', kind: 'service', unit: 'piece', unitPrice: 48, costPrice: 35.52, taxRate: 0, status: 'active' },
      { id: 'itm-5', businessId: BIZ_PRINTING_ID, code: 'PRT-0062', name: 'FLEXY - 3 X 6', kind: 'service', unit: 'piece', unitPrice: 72, costPrice: 53.28, taxRate: 0, status: 'active' },
      { id: 'itm-6', businessId: BIZ_PRINTING_ID, code: 'PRT-0065', name: 'FLEXY - 4 X 2', kind: 'service', unit: 'piece', unitPrice: 32, costPrice: 23.68, taxRate: 0, status: 'active' },
      { id: 'itm-7', businessId: BIZ_PRINTING_ID, code: 'PRT-0069', name: 'FLEXY - 4 X 4', kind: 'service', unit: 'piece', unitPrice: 64, costPrice: 47.36, taxRate: 0, status: 'active' },
      { id: 'itm-8', businessId: BIZ_PRINTING_ID, code: 'PRT-0072', name: 'FLEXY - 4 X 5', kind: 'service', unit: 'piece', unitPrice: 80, costPrice: 59.2, taxRate: 0, status: 'active' },
      { id: 'itm-9', businessId: BIZ_PRINTING_ID, code: 'PRT-0080', name: 'SAV STICKER - 4 X 3', kind: 'service', unit: 'piece', unitPrice: 42, costPrice: 31.08, taxRate: 0, status: 'active' },
      { id: 'itm-10', businessId: BIZ_PRINTING_ID, code: 'PRT-0091', name: 'A5 Flyers Full Colour (100 pcs)', kind: 'service', unit: 'pack', unitPrice: 150, costPrice: 111, taxRate: 0, status: 'active' },
    ],
    quotations: [
      {
        id: 'a66e726e-3060-4445-9cdc-b3a9be93dc31',
        businessId: BIZ_PRINTING_ID,
        customerId: '1416dd7f-b6ca-4635-bfc0-3eb80b75d4f5',
        customerName: 'Mr. Peprah Lawrence',
        quoteNumber: 'QT-2026-0001',
        quoteDate: '2026-11-26',
        expiryDate: '2026-12-15',
        lines: [
          { itemId: 'itm-7', description: 'FLEXY - 4 X 4 Banner (x4)', quantity: 4, unitPrice: 64, total: 256 },
          { itemId: 'itm-10', description: 'Event Handbills & Design', quantity: 1, unitPrice: 94, total: 94 },
        ],
        total: 350,
        status: 'converted',
        notes: 'Converted to print job JOB-2026-0004.',
      },
    ],
    invoices: [
      {
        id: 'de96b4d5-2d36-42af-9ab7-6e545ef772be',
        businessId: BIZ_PRINTING_ID,
        customerId: '9054e583-ac58-431c-a013-50524cbf645c',
        customerName: 'Mr. Emmanuel Acquah',
        invoiceNumber: 'INV-2026-0001',
        issueDate: '2026-11-25',
        dueDate: '2026-12-05',
        lines: [{ itemId: 'itm-5', description: 'FLEXY - 3 X 6 Event Banner', quantity: 2, unitPrice: 72, total: 144 }],
        subtotal: 144,
        taxAmount: 0,
        total: 144,
        paidAmount: 144,
        status: 'paid',
        qrToken: 'qr-inv-2026-0001',
        reviewToken: 'rev-inv-2026-0001',
        notes: 'Paid in full on pickup.',
        createdAt: '2026-11-25T10:15:00.000Z',
      },
      {
        id: 'e6cbdfc7-cf3a-47c2-bcc3-b14157aa52d8',
        businessId: BIZ_PRINTING_ID,
        customerId: 'de5d040a-3f7a-4c6e-8d45-cd7a00448b3e',
        customerName: 'Ek. Essuehyia - Sunday School',
        invoiceNumber: 'INV-2026-0024',
        issueDate: '2026-11-30',
        dueDate: '2026-12-10',
        lines: [{ itemId: 'itm-10', description: 'Sunday School Programme Posters & Flexy', quantity: 1, unitPrice: 170, total: 170 }],
        subtotal: 170,
        taxAmount: 0,
        total: 170,
        paidAmount: 170,
        status: 'paid',
        qrToken: 'qr-inv-2026-0024',
        reviewToken: 'rev-inv-2026-0024',
        notes: 'Cash received at front desk.',
        createdAt: '2026-11-30T15:00:00.000Z',
      },
      {
        id: 'inv-26',
        businessId: BIZ_PRINTING_ID,
        customerId: 'cust-5',
        customerName: 'Bro. Prince Ayew',
        invoiceNumber: 'INV-2026-0026',
        issueDate: '2026-12-01',
        dueDate: '2026-12-14',
        lines: [
          { itemId: 'itm-8', description: 'FLEXY - 4 X 5 Harvest Banner (x2)', quantity: 2, unitPrice: 80, total: 160 },
          { itemId: 'itm-6', description: 'FLEXY - 4 X 2 Directional Sign', quantity: 1, unitPrice: 30, total: 30 },
        ],
        subtotal: 190,
        taxAmount: 0,
        total: 190,
        paidAmount: 0,
        status: 'sent',
        qrToken: 'qr-inv-2026-0026',
        reviewToken: 'rev-inv-2026-0026',
        notes: 'Awaiting collection payment.',
        createdAt: '2026-12-01T09:10:00.000Z',
      },
      {
        id: 'inv-29',
        businessId: BIZ_PRINTING_ID,
        customerId: '1416dd7f-b6ca-4635-bfc0-3eb80b75d4f5',
        customerName: 'Mr. Peprah Lawrence',
        invoiceNumber: 'INV-2026-0029',
        issueDate: '2026-12-02',
        dueDate: '2026-12-12',
        lines: [{ itemId: 'itm-10', description: 'A5 Flyers Full Colour (100 pcs)', quantity: 1, unitPrice: 150, total: 150 }],
        subtotal: 150,
        taxAmount: 0,
        total: 150,
        paidAmount: 0,
        status: 'sent',
        qrToken: 'qr-inv-2026-0029',
        reviewToken: 'rev-inv-2026-0029',
        notes: 'Balance due on delivery.',
        createdAt: '2026-12-02T11:30:00.000Z',
      },
    ],
    invoiceRequests: [
      {
        id: 'ireq-1',
        businessId: BIZ_PRINTING_ID,
        customerName: 'Ekumfi District Assembly Youth',
        customerPhone: '0244511209',
        customerEmail: '',
        lines: [{ itemId: 'itm-5', description: 'FLEXY - 3 X 6 Banner', quantity: 2, unitPrice: 72, total: 144 }],
        total: 144,
        notes: 'Submitted from public price list — needed before Saturday morning.',
        status: 'pending',
        createdAt: '2026-12-03T10:15:00.000Z',
      },
    ],
    payments: [
      {
        id: 'da41f261-05a5-44b3-b162-7e4089917b84',
        businessId: BIZ_PRINTING_ID,
        invoiceId: 'de96b4d5-2d36-42af-9ab7-6e545ef772be',
        invoiceNumber: 'INV-2026-0001',
        customerId: '9054e583-ac58-431c-a013-50524cbf645c',
        customerName: 'Mr. Emmanuel Acquah',
        receiptNumber: 'RCT-2026-0001',
        paymentDate: '2026-11-29',
        amount: 144,
        method: 'mobile_money',
        reference: 'MOMO-2911-8841',
        notes: 'MTN MoMo payment',
        moneyAccountId: 'acc-momo',
        createdAt: '2026-11-29T21:07:49.000Z',
      },
      {
        id: '7749bd84-4f7d-4a26-afd7-a53095c852d2',
        businessId: BIZ_PRINTING_ID,
        invoiceId: 'e6cbdfc7-cf3a-47c2-bcc3-b14157aa52d8',
        invoiceNumber: 'INV-2026-0024',
        customerId: 'de5d040a-3f7a-4c6e-8d45-cd7a00448b3e',
        customerName: 'Ek. Essuehyia - Sunday School',
        receiptNumber: 'RCT-2026-0003',
        paymentDate: '2026-11-30',
        amount: 170,
        method: 'cash',
        reference: 'CASH-3011',
        notes: 'Received at counter',
        moneyAccountId: 'acc-cash',
        createdAt: '2026-11-30T15:34:17.000Z',
      },
    ],
    printJobs: [
      {
        id: '7af7659d-c2c6-4ccc-ac76-9ba50b9655e2',
        businessId: BIZ_PRINTING_ID,
        jobNumber: 'JOB-2026-0001',
        title: 'Sunday School Harvest Flexy Banner',
        customerId: 'de5d040a-3f7a-4c6e-8d45-cd7a00448b3e',
        customerName: 'Ek. Essuehyia - Sunday School',
        material: 'flexy',
        widthFt: 6,
        heightFt: 4,
        quantity: 1,
        paperSize: '6 x 4 ft',
        colors: 'CMYK Full Colour',
        isDesignerRate: false,
        quotedAmount: 170,
        dueDate: '2026-12-06',
        assignedEmployeeId: '60c07846-7270-453d-b82d-8aa5d4883a6f',
        assignedEmployeeName: 'GODFRED EGYIR',
        status: 'printing',
        notes: 'Eyelets on all 4 corners.',
        createdAt: '2026-11-30T09:00:00.000Z',
      },
      {
        id: 'pj-4',
        businessId: BIZ_PRINTING_ID,
        jobNumber: 'JOB-2026-0004',
        title: 'Quotation QT-2026-0001 — Mr Peprah Lawrence',
        customerId: '1416dd7f-b6ca-4635-bfc0-3eb80b75d4f5',
        customerName: 'Mr. Peprah Lawrence',
        material: 'flexy',
        widthFt: 4,
        heightFt: 4,
        quantity: 4,
        paperSize: '4 x 4 ft',
        colors: 'CMYK',
        isDesignerRate: false,
        quotedAmount: 350,
        dueDate: '2026-12-08',
        assignedEmployeeId: '60c07846-7270-453d-b82d-8aa5d4883a6f',
        assignedEmployeeName: 'GODFRED EGYIR',
        status: 'designing',
        notes: 'Created automatically from quotation QT-2026-0001.',
        createdAt: '2026-12-01T10:03:08.000Z',
      },
      {
        id: 'pj-5',
        businessId: BIZ_PRINTING_ID,
        jobNumber: 'JOB-2026-0005',
        title: 'Harvest Banner — Bro. Prince Ayew',
        customerId: 'cust-5',
        customerName: 'Bro. Prince Ayew',
        material: 'flexy',
        widthFt: 4,
        heightFt: 5,
        quantity: 2,
        paperSize: '4 x 5 ft',
        colors: 'CMYK',
        isDesignerRate: false,
        quotedAmount: 190,
        dueDate: '2026-12-09',
        assignedEmployeeId: '60c07846-7270-453d-b82d-8aa5d4883a6f',
        assignedEmployeeName: 'GODFRED EGYIR',
        status: 'new',
        notes: 'Needs proof approval via WhatsApp.',
        createdAt: '2026-12-02T12:00:00.000Z',
      },
      {
        id: 'pj-8',
        businessId: BIZ_PRINTING_ID,
        jobNumber: 'JOB-2026-0008',
        title: 'Shopfront SAV Sticker — Miss Janifa Nyame',
        customerId: 'cust-6',
        customerName: 'Miss Janifa Nyame',
        material: 'sav',
        widthFt: 4,
        heightFt: 3,
        quantity: 1,
        paperSize: '4 x 3 ft',
        colors: 'CMYK Gloss',
        isDesignerRate: false,
        quotedAmount: 48,
        dueDate: '2026-12-03',
        assignedEmployeeId: '60c07846-7270-453d-b82d-8aa5d4883a6f',
        assignedEmployeeName: 'GODFRED EGYIR',
        status: 'delivered',
        notes: 'Delivered & signed off.',
        createdAt: '2026-11-28T15:00:00.000Z',
      },
    ],
    stockItems: [
      { id: 'stk-1', businessId: BIZ_PRINTING_ID, sku: 'MAT-FLX-320', name: 'Flexy Frontlit Roll (3.2m x 50m)', unit: 'roll', quantityOnHand: 4, reorderLevel: 2, unitCost: 920 },
      { id: 'stk-2', businessId: BIZ_PRINTING_ID, sku: 'MAT-SAV-152', name: 'SAV Self-Adhesive Vinyl Roll (1.52m x 50m)', unit: 'roll', quantityOnHand: 3, reorderLevel: 2, unitCost: 780 },
      { id: 'stk-3', businessId: BIZ_PRINTING_ID, sku: 'INK-ECO-C', name: 'Eco-Solvent Ink Set (CMYK 1L Bottles)', unit: 'set', quantityOnHand: 2, reorderLevel: 2, unitCost: 640 },
      { id: 'stk-4', businessId: BIZ_PRINTING_ID, sku: 'PAP-AA-A4', name: 'Double A 80gsm A4 Paper Box', unit: 'box', quantityOnHand: 9, reorderLevel: 4, unitCost: 295 },
    ],
    stockCounts: [],
    dailyClosings: [],
    purchaseOrders: [
      {
        id: 'po-1',
        businessId: BIZ_PRINTING_ID,
        poNumber: 'PO-2026-0001',
        supplierName: 'Accra Media & Flexy Depot',
        orderDate: '2026-11-24',
        itemsSummary: '2x Flexy Frontlit Roll (3.2m), 1x SAV Roll',
        totalAmount: 2620,
        status: 'received',
      },
    ],
    moneyAccounts: [
      { id: 'acc-cash', businessId: BIZ_PRINTING_ID, name: 'Press Front Desk Cash', kind: 'cash', accountNumber: 'CASH-01', provider: 'Cash Drawer', balance: 1450 },
      { id: 'acc-momo', businessId: BIZ_PRINTING_ID, name: 'MTN MoMo Merchant', kind: 'momo', accountNumber: '0556804408', provider: 'MTN MoMo', balance: 2840 },
      { id: 'acc-bank', businessId: BIZ_PRINTING_ID, name: 'CAL Bank Business Account', kind: 'bank', accountNumber: '1400005514772', provider: 'CAL Bank Limited', balance: 6200 },
    ],
    ledgerAccounts: [
      { id: 'la-1', businessId: BIZ_PRINTING_ID, code: '1000', name: 'Cash on hand', type: 'asset', balance: 1450 },
      { id: 'la-2', businessId: BIZ_PRINTING_ID, code: '1020', name: 'Bank accounts', type: 'asset', balance: 6200 },
      { id: 'la-3', businessId: BIZ_PRINTING_ID, code: '1030', name: 'Mobile money wallets', type: 'asset', balance: 2840 },
      { id: 'la-4', businessId: BIZ_PRINTING_ID, code: '1100', name: 'Accounts receivable (debtors)', type: 'asset', balance: 340 },
      { id: 'la-5', businessId: BIZ_PRINTING_ID, code: '2200', name: 'VAT / NHIL / GETFund payable', type: 'liability', balance: 0 },
      { id: 'la-6', businessId: BIZ_PRINTING_ID, code: '2210', name: 'PAYE payable (GRA)', type: 'liability', balance: 0 },
      { id: 'la-7', businessId: BIZ_PRINTING_ID, code: '2220', name: 'SSNIT payable', type: 'liability', balance: 148 },
      { id: 'la-8', businessId: BIZ_PRINTING_ID, code: '3000', name: "Owner's capital / stated capital", type: 'equity', balance: 9500 },
      { id: 'la-9', businessId: BIZ_PRINTING_ID, code: '4000', name: 'Sales revenue', type: 'income', balance: 1654 },
      { id: 'la-10', businessId: BIZ_PRINTING_ID, code: '6000', name: 'Salaries & wages', type: 'expense', balance: 1250 },
      { id: 'la-11', businessId: BIZ_PRINTING_ID, code: '6010', name: 'Employer SSNIT contribution', type: 'expense', balance: 104 },
    ],
    expenses: [
      {
        id: 'exp-1',
        businessId: BIZ_PRINTING_ID,
        date: '2026-12-01',
        category: 'Utilities (electricity & water)',
        description: 'ECG Prepaid Meter Top-up for Press Room',
        amount: 180,
        accountCode: '6000',
        moneyAccountId: 'acc-momo',
        vendor: 'ECG Ekumfi',
        createdAt: '2026-12-01T14:20:00.000Z',
      },
      {
        id: 'exp-2',
        businessId: BIZ_PRINTING_ID,
        date: '2026-12-02',
        category: 'Materials & consumables',
        description: 'Eyelets & Superglue finishing supplies',
        amount: 65,
        accountCode: '6000',
        moneyAccountId: 'acc-cash',
        vendor: 'Essarkyir Hardware',
        createdAt: '2026-12-02T09:45:00.000Z',
      },
    ],
    momoJournal: [
      {
        id: 'mj-1',
        businessId: BIZ_MOMO_ID,
        entryNo: 'MJ-2026-0001',
        entryDate: '2026-12-01',
        category: 'starting_capital',
        network: 'Cash Vault',
        amount: 9700,
        description: 'Opening working capital across Cash Drawer & MTN/Telecel floats',
        recordedBy: 'ALFRED PRINCE GADZETI',
        createdAt: '2026-12-01T08:00:00.000Z',
      },
      {
        id: 'mj-2',
        businessId: BIZ_MOMO_ID,
        entryNo: 'MJ-2026-0002',
        entryDate: '2026-12-03',
        category: 'commission',
        network: 'MTN MoMo',
        amount: 94.5,
        description: 'Daily MTN Agent commission settlement',
        recordedBy: 'ALFRED PRINCE GADZETI',
        createdAt: '2026-12-03T18:10:00.000Z',
      },
    ],
    journalEntries: [
      {
        id: 'je-1',
        businessId: BIZ_PRINTING_ID,
        entryNo: 'JV-2026-0001',
        entryDate: '2026-11-30',
        debitAccount: '6000 Salaries & wages',
        creditAccount: '1020 Bank accounts',
        amount: 1250,
        memo: 'November 2026 net payroll disbursement & statutory provision',
        recordedBy: 'ALFRED PRINCE GADZETI',
        createdAt: '2026-11-30T17:00:00.000Z',
      },
    ],
    archivedJournalEntries: [],
    employees: [
      {
        id: 'a5880d89-3e22-43a7-b0ef-edbe448828fb',
        businessId: BIZ_PRINTING_ID,
        userId: '1fe3a8a9-055b-4281-91ef-a8060ad10971',
        staffNumber: 'STF-2026-0001',
        fullName: 'ALFRED PRINCE GADZETI',
        phone: '0556804408',
        email: 'godsentbuz@gmail.com',
        jobTitle: 'CEO / Administrator',
        employmentType: 'full_time',
        hireDate: '2026-11-25',
        basicSalary: 800,
        allowances: 150,
        ssnitMember: true,
        payoutMethod: 'momo',
        momoNetwork: 'MTN',
        momoNumber: '0556804408',
        bankName: 'CAL Bank Limited',
        bankAccount: '1400005514772',
        savingsBalance: 300,
        loanBalance: 0,
        status: 'active',
      },
      {
        id: '60c07846-7270-453d-b82d-8aa5d4883a6f',
        businessId: BIZ_PRINTING_ID,
        userId: 'eff58954-9c34-4dc9-97b3-d9d3826f7cf4',
        staffNumber: 'STF-2026-0003',
        fullName: 'GODFRED EGYIR',
        phone: '0248699120',
        email: 'godfredegyir100@gmail.com',
        jobTitle: 'Printing Press Operator',
        employmentType: 'full_time',
        hireDate: '2026-12-01',
        basicSalary: 450,
        allowances: 50,
        ssnitMember: true,
        payoutMethod: 'momo',
        momoNetwork: 'MTN',
        momoNumber: '0248699120',
        bankName: '',
        bankAccount: '',
        savingsBalance: 100,
        loanBalance: 0,
        status: 'active',
      },
    ],
    payrollRuns: [
      {
        id: 'pr-nov-2026',
        businessId: BIZ_PRINTING_ID,
        monthLabel: 'November 2026',
        runDate: '2026-11-30',
        staffCount: 2,
        totalGross: 1450,
        totalSsnitEmployee: 68.75,
        totalSsnitEmployer: 162.5,
        totalPaye: 18.25,
        totalNet: 1363,
        status: 'paid',
        items: [
          {
            employeeId: 'a5880d89-3e22-43a7-b0ef-edbe448828fb',
            fullName: 'ALFRED PRINCE GADZETI',
            staffNumber: 'STF-2026-0001',
            gross: 950,
            ssnitEmployee: 44,
            ssnitEmployer: 104,
            paye: 18.25,
            netPay: 887.75,
          },
          {
            employeeId: '60c07846-7270-453d-b82d-8aa5d4883a6f',
            fullName: 'GODFRED EGYIR',
            staffNumber: 'STF-2026-0003',
            gross: 500,
            ssnitEmployee: 24.75,
            ssnitEmployer: 58.5,
            paye: 0,
            netPay: 475.25,
          },
        ],
      },
    ],
    attendanceRecords: [
      {
        id: 'att-1',
        businessId: BIZ_PRINTING_ID,
        employeeId: '60c07846-7270-453d-b82d-8aa5d4883a6f',
        employeeName: 'GODFRED EGYIR',
        date: '2026-12-03',
        checkIn: '07:54',
        checkOut: '17:15',
        status: 'present',
        notes: 'On time for morning press warm-up.',
      },
    ],
    leaveRequests: [
      {
        id: 'lv-1',
        businessId: BIZ_PRINTING_ID,
        employeeId: '60c07846-7270-453d-b82d-8aa5d4883a6f',
        employeeName: 'GODFRED EGYIR',
        leaveType: 'Annual',
        startDate: '2026-12-28',
        endDate: '2026-12-30',
        reason: 'Year-end family visit in Mankessim',
        status: 'pending',
        createdAt: '2026-12-02T11:00:00.000Z',
      },
    ],
    hrLetters: [
      {
        id: 'let-1',
        businessId: BIZ_PRINTING_ID,
        token: 'offer-godfred-2026',
        letterType: 'appointment',
        recipientName: 'GODFRED EGYIR',
        recipientEmail: 'godfredegyir100@gmail.com',
        recipientPhone: '0248699120',
        roleTitle: 'Printing Press Operator',
        salaryGhs: 500,
        startDate: '2026-12-01',
        body: 'LETTER OF APPOINTMENT — G\'GAP PRINTING PRESS\n\nDear Godfred Egyir,\n\nWe are pleased to appoint you as Printing Press Operator at G\'GAP Printing Press, Ekumfi Essarkyir, effective 1st December 2026.\n\nREMUNERATION: Basic salary of GHS 450.00 plus GHS 50.00 monthly allowance, subject to SSNIT Tier 1 & Tier 2 contributions and GRA PAYE where applicable.\n\nWORKING HOURS: Monday to Saturday, 8:00 AM – 5:30 PM.\n\nWe look forward to your dedicated service.',
        status: 'accepted',
        respondedAt: '2026-12-01T08:30:00.000Z',
        createdAt: '2026-11-28T10:00:00.000Z',
      },
    ],
    resignations: [],
    serviceReviews: [
      {
        id: '71bca3ca-b7c1-4047-b319-21ae7284dfdb',
        businessId: BIZ_PRINTING_ID,
        invoiceId: 'de96b4d5-2d36-42af-9ab7-6e545ef772be',
        invoiceNumber: 'INV-2026-0001',
        customerName: 'Mr. Emmanuel Acquah',
        serviceRating: 5,
        qualityRating: 5,
        timelinessRating: 5,
        comments: 'Good job — sharp colours and delivered right on time.',
        submittedAt: '2026-11-29T21:40:34.000Z',
      },
      {
        id: 'rev-2',
        businessId: BIZ_PRINTING_ID,
        invoiceId: 'e6cbdfc7-cf3a-47c2-bcc3-b14157aa52d8',
        invoiceNumber: 'INV-2026-0024',
        customerName: 'Ek. Essuehyia - Sunday School',
        serviceRating: 5,
        qualityRating: 5,
        timelinessRating: 4,
        comments: 'Very neat finishing on the church programme banners.',
        submittedAt: '2026-12-01T16:10:00.000Z',
      },
    ],
    vacancies: [
      {
        id: 'vac-1',
        businessId: BIZ_PRINTING_ID,
        title: 'Junior Graphic Designer & Press Assistant',
        department: 'Design & Large-Format Press',
        location: 'Ekumfi Essarkyir, Central Region',
        employmentType: 'Full-time',
        summary: 'Assist with CorelDRAW/Photoshop layouts, banner finishing, and front-desk client service.',
        requirements: 'SHS or tertiary qualification, strong visual sense, willingness to learn large-format printing.',
        closingDate: '2027-01-31',
        published: true,
      },
      {
        id: 'vac-2',
        businessId: BIZ_MOMO_ID,
        title: 'Mobile Money Teller & Customer Agent',
        department: 'MoMo Operations',
        location: 'Ekumfi Essarkyir Junction',
        employmentType: 'Full-time',
        summary: 'Handle daily cash-in/cash-out, merchant payments, and end-of-day float balancing.',
        requirements: 'Trustworthy, accurate with figures, familiar with MTN MoMo and Telecel Cash workflows.',
        closingDate: '2027-01-20',
        published: true,
      },
    ],
    jobApplications: [],
    apprenticeshipProgrammes: [
      {
        id: '1200a02a-90e6-4e19-80d3-787fb6f25848',
        businessId: BIZ_PRINTING_ID,
        title: 'Graphic Designing',
        description:
          'We are seeking a creative and dedicated individual for a Graphic Design Apprenticeship. The trainee will gain practical skills in designing flyers, posters, banners, business cards, logos, invitations, and other promotional materials. Training will cover the use of professional design software, colour combinations, typography, photo editing, layout design, and printing preparation. Applicants must be creative, willing to learn, hardworking, and committed to developing their skills in the printing and graphic design industry.',
        requirements:
          '- Application fee of GHC 120.00\n- A4 paper ---- 1 box of Double A paper\n- One plastic Chair (metal legs)\n- Apprenticeship Programme fee of GHC 1500.00',
        formPrice: 1,
        freeSlots: 2,
        published: true,
      },
    ],
    apprenticeshipApplications: [],
    apprenticeshipVouchers: [],
    freeGrants: [
      {
        id: 'fg-1',
        programmeId: '1200a02a-90e6-4e19-80d3-787fb6f25848',
        programmeTitle: 'Graphic Designing',
        voucherCode: 'FREE-GGAP-2026A',
        recipientName: 'Ekumfi Community Youth Slot #1',
        recipientPhone: '',
        issuedBy: 'ALFRED PRINCE GADZETI',
        redeemed: false,
        createdAt: '2026-12-01T10:00:00.000Z',
      },
    ],
    inquiries: [],
    momoBalances: [
      {
        id: 'momo-1',
        businessId: BIZ_MOMO_ID,
        date: '2026-12-03',
        network: 'MTN MoMo',
        openingCash: 3500,
        openingFloat: 6200,
        closingCash: 4120,
        closingFloat: 5580,
        commissionEarned: 94.5,
        recordedBy: 'ALFRED PRINCE GADZETI',
      },
    ],
    businessLoans: [
      {
        id: 'loan-1',
        businessId: BIZ_PRINTING_ID,
        lender: 'Ekumfi Rural Bank SME Facility',
        principal: 5000,
        interestRate: 18,
        balanceRemaining: 3200,
        monthlyInstallment: 480,
        dueDate: '2027-06-30',
        status: 'active',
      },
    ],
    auditLogs: [
      {
        id: 'aud-1',
        userId: '1fe3a8a9-055b-4281-91ef-a8060ad10971',
        userName: 'ALFRED PRINCE GADZETI',
        action: 'recorded payment',
        entity: 'RCT-2026-0003 (GHS 170.00)',
        detail: 'Ek. Essuehyia - Sunday School settled INV-2026-0024',
        createdAt: '2026-11-30T15:34:17.000Z',
      },
      {
        id: 'aud-2',
        userId: 'eff58954-9c34-4dc9-97b3-d9d3826f7cf4',
        userName: 'GODFRED EGYIR',
        action: 'updated job',
        entity: 'JOB-2026-0001',
        detail: 'Moved Sunday School Harvest Flexy Banner to printing',
        createdAt: '2026-12-02T14:15:00.000Z',
      },
    ],
    letterTemplates: getDefaultLetterTemplates(),
    customFormQuestions: getDefaultFormQuestions(),
    applicationFormConfigs: getDefaultApplicationFormConfigs(),
    rolePermissions: getDefaultRolePermissions(),
  };
}

let cachedState: DatabaseState | null = null;

function normalizeState(parsed: Partial<DatabaseState>): DatabaseState {
  const fresh = createInitialState();
  return {
    ...fresh,
    ...parsed,
    settings: { ...fresh.settings, ...(parsed.settings || {}) },
    users:
      Array.isArray(parsed.users) && parsed.users.length > 0
        ? parsed.users
        : fresh.users.filter((u) => u.role === 'ceo'),
    boardMembers: Array.isArray(parsed.boardMembers) ? parsed.boardMembers : [],
    businesses: Array.isArray(parsed.businesses) ? parsed.businesses : [],
    branches: Array.isArray(parsed.branches) ? parsed.branches : [],
    departments: Array.isArray(parsed.departments) ? parsed.departments : [],
    customers: Array.isArray(parsed.customers) ? parsed.customers : [],
    suppliers: Array.isArray(parsed.suppliers) ? parsed.suppliers : [],
    supplierPayments: Array.isArray(parsed.supplierPayments) ? parsed.supplierPayments : [],
    items: Array.isArray(parsed.items) ? parsed.items : [],
    quotations: Array.isArray(parsed.quotations) ? parsed.quotations : [],
    invoices: Array.isArray(parsed.invoices) ? parsed.invoices : [],
    invoiceRequests: Array.isArray(parsed.invoiceRequests) ? parsed.invoiceRequests : [],
    payments: Array.isArray(parsed.payments) ? parsed.payments : [],
    printJobs: Array.isArray(parsed.printJobs) ? parsed.printJobs : [],
    stockItems: Array.isArray(parsed.stockItems) ? parsed.stockItems : [],
    stockCounts: Array.isArray(parsed.stockCounts) ? parsed.stockCounts : [],
    dailyClosings: Array.isArray(parsed.dailyClosings) ? parsed.dailyClosings : [],
    purchaseOrders: Array.isArray(parsed.purchaseOrders) ? parsed.purchaseOrders : [],
    moneyAccounts: Array.isArray(parsed.moneyAccounts) ? parsed.moneyAccounts : [],
    ledgerAccounts: Array.isArray(parsed.ledgerAccounts) ? parsed.ledgerAccounts : [],
    expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
    momoJournal: Array.isArray(parsed.momoJournal) ? parsed.momoJournal : [],
    journalEntries: Array.isArray(parsed.journalEntries) ? parsed.journalEntries : [],
    archivedJournalEntries: Array.isArray(parsed.archivedJournalEntries) ? parsed.archivedJournalEntries : [],
    employees: Array.isArray(parsed.employees) ? parsed.employees : [],
    payrollRuns: Array.isArray(parsed.payrollRuns) ? parsed.payrollRuns : [],
    payItems: Array.isArray(parsed.payItems) ? parsed.payItems : [],
    staffLoans: Array.isArray(parsed.staffLoans) ? parsed.staffLoans : [],
    savingsWithdrawals: Array.isArray(parsed.savingsWithdrawals) ? parsed.savingsWithdrawals : [],
    savingsDeposits: Array.isArray(parsed.savingsDeposits) ? parsed.savingsDeposits : [],
    savingsBankByBusiness: parsed.savingsBankByBusiness || {},
    attendanceRecords: Array.isArray(parsed.attendanceRecords) ? parsed.attendanceRecords : [],
    leaveRequests: Array.isArray(parsed.leaveRequests) ? parsed.leaveRequests : [],
    hrLetters: Array.isArray(parsed.hrLetters) ? parsed.hrLetters : [],
    resignations: Array.isArray(parsed.resignations) ? parsed.resignations : [],
    serviceReviews: Array.isArray(parsed.serviceReviews) ? parsed.serviceReviews : [],
    vacancies: Array.isArray(parsed.vacancies) ? parsed.vacancies : [],
    jobApplications: Array.isArray(parsed.jobApplications) ? parsed.jobApplications : [],
    apprenticeshipProgrammes: Array.isArray(parsed.apprenticeshipProgrammes) ? parsed.apprenticeshipProgrammes : [],
    apprenticeshipApplications: Array.isArray(parsed.apprenticeshipApplications) ? parsed.apprenticeshipApplications : [],
    apprenticeshipVouchers: Array.isArray(parsed.apprenticeshipVouchers) ? parsed.apprenticeshipVouchers : [],
    freeGrants: Array.isArray(parsed.freeGrants) ? parsed.freeGrants : [],
    inquiries: Array.isArray(parsed.inquiries) ? parsed.inquiries : [],
    momoBalances: Array.isArray(parsed.momoBalances) ? parsed.momoBalances : [],
    businessLoans: Array.isArray(parsed.businessLoans) ? parsed.businessLoans : [],
    auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
    emailNotifications: Array.isArray(parsed.emailNotifications) ? parsed.emailNotifications : [],
    letterTemplates: Array.isArray(parsed.letterTemplates) ? parsed.letterTemplates : [],
    customFormQuestions: Array.isArray(parsed.customFormQuestions) ? parsed.customFormQuestions : [],
    applicationFormConfigs: Array.isArray(parsed.applicationFormConfigs) ? parsed.applicationFormConfigs : [],
    rolePermissions: { ...getDefaultRolePermissions(), ...(parsed.rolePermissions || {}) },
  };
}

function syncToSupabase(state: DatabaseState): void {
  const url = process.env.SUPABASE_URL?.replace(/\/$/, '');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return;
  void fetch(`${url}/rest/v1/ggap_app_state?on_conflict=id`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: key,
      Authorization: `Bearer ${key}`,
      Prefer: 'resolution=merge-duplicates',
    },
    body: JSON.stringify({
      id: 'primary',
      payload: state,
      updated_at: new Date().toISOString(),
    }),
  }).catch((err) => {
    console.warn('Supabase background sync warning:', (err as Error).message);
  });
}

export async function hydrateFromSupabase(): Promise<void> {
  const url = process.env.SUPABASE_URL?.replace(/\/$/, '');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return;
  try {
    const res = await fetch(`${url}/rest/v1/ggap_app_state?id=eq.primary&select=payload`, {
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
      },
    });
    if (!res.ok) return;
    const rows = (await res.json()) as { payload?: Partial<DatabaseState> }[];
    if (rows[0]?.payload) {
      cachedState = normalizeState(rows[0].payload);
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      fs.writeFileSync(DB_PATH, JSON.stringify(cachedState, null, 2), 'utf8');
    }
  } catch (err) {
    console.warn('Supabase hydrate warning:', (err as Error).message);
  }
}

export function getDb(): DatabaseState {
  if (cachedState) return cachedState;
  try {
    if (fs.existsSync(DB_PATH)) {
      const raw = fs.readFileSync(DB_PATH, 'utf8');
      cachedState = normalizeState(JSON.parse(raw) as Partial<DatabaseState>);
      return cachedState;
    }
  } catch {
    // Fallback to fresh seed if file corrupted
  }
  const seed = createInitialState();
  cachedState = normalizeState({
    settings: seed.settings,
    users: seed.users.filter((u) => u.role === 'ceo'),
    rolePermissions: getDefaultRolePermissions(),
  });
  saveDb(cachedState);
  return cachedState;
}

export function saveDb(state: DatabaseState): void {
  cachedState = state;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(DB_PATH, JSON.stringify(state, null, 2), 'utf8');
  syncToSupabase(state);
}

export function appendAudit(
  db: DatabaseState,
  user: UserAccount,
  action: string,
  entity: string,
  detail: string
): void {
  db.auditLogs.unshift({
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    userId: user.id,
    userName: user.fullName,
    action,
    entity,
    detail,
    createdAt: new Date().toISOString(),
  });
  if (db.auditLogs.length > 80) {
    db.auditLogs.length = 80;
  }
}

export function sanitizeUser(user: UserAccount) {
  const { passwordHash: _ignored, ...safe } = user;
  return safe;
}
