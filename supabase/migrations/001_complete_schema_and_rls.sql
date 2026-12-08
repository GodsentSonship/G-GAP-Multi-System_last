-- ============================================================================
-- G'GAP Multi-System — Complete Non-Destructive Supabase PostgreSQL Migration
-- Version: 001_complete_schema_and_rls.sql
-- Safe to run multiple times (idempotent: CREATE IF NOT EXISTS only).
-- Does NOT drop tables, truncate records, reset data, or insert fake records.
-- ============================================================================

-- 1. Automatic updated_at helper trigger function
CREATE OR REPLACE FUNCTION public.ggap_set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- 2. Primary atomic application state store (used by Express backend)
CREATE TABLE IF NOT EXISTS public.ggap_app_state (
  id TEXT PRIMARY KEY DEFAULT 'primary',
  payload JSONB NOT NULL,
  version BIGINT NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Add version column safely if upgrading from an older ggap_app_state table
ALTER TABLE public.ggap_app_state
  ADD COLUMN IF NOT EXISTS version BIGINT NOT NULL DEFAULT 1;

-- Connectivity verification table (tiny ping row for db-verify health checks)
CREATE TABLE IF NOT EXISTS public.ggap_health_checks (
  id TEXT PRIMARY KEY DEFAULT 'ping',
  checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  checked_by TEXT NOT NULL DEFAULT 'system'
);

DROP TRIGGER IF EXISTS trg_ggap_app_state_updated_at ON public.ggap_app_state;
CREATE TRIGGER trg_ggap_app_state_updated_at
  BEFORE UPDATE ON public.ggap_app_state
  FOR EACH ROW
  EXECUTE FUNCTION public.ggap_set_updated_at();

-- 3. Core Multi-Business Entity Tables
CREATE TABLE IF NOT EXISTS public.businesses (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  trading_name TEXT NOT NULL DEFAULT '',
  industry TEXT NOT NULL DEFAULT 'other',
  registration_number TEXT NOT NULL DEFAULT '',
  tax_id TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  region TEXT NOT NULL DEFAULT 'Central',
  district TEXT NOT NULL DEFAULT '',
  ghana_post_gps TEXT NOT NULL DEFAULT '',
  website TEXT NOT NULL DEFAULT '',
  logo_url TEXT NOT NULL DEFAULT '',
  currency TEXT NOT NULL DEFAULT 'GHS',
  financial_year_start TEXT NOT NULL DEFAULT '2026-01-01',
  slogan TEXT NOT NULL DEFAULT '',
  mission_statement TEXT NOT NULL DEFAULT '',
  vision_statement TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active',
  sav_price_per_sqft NUMERIC(10,2) NOT NULL DEFAULT 3.50,
  flexy_price_per_sqft NUMERIC(10,2) NOT NULL DEFAULT 4.00,
  sav_price_per_sqft_designer NUMERIC(10,2) NOT NULL DEFAULT 2.60,
  flexy_price_per_sqft_designer NUMERIC(10,2) NOT NULL DEFAULT 3.00,
  production_cost_percent NUMERIC(5,2) NOT NULL DEFAULT 74,
  production_cost_breakdown JSONB NOT NULL DEFAULT '[]'::jsonb,
  sms_settings JSONB NOT NULL DEFAULT '{}'::jsonb,
  payment_settings JSONB NOT NULL DEFAULT '{}'::jsonb,
  debt_limit NUMERIC(12,2) NOT NULL DEFAULT 200,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.branches (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  code TEXT NOT NULL DEFAULT '',
  manager_name TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  ghana_post_gps TEXT NOT NULL DEFAULT '',
  is_main BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_branches_business_id ON public.branches(business_id);

CREATE TABLE IF NOT EXISTS public.departments (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  code TEXT NOT NULL DEFAULT '',
  head_name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_departments_business_id ON public.departments(business_id);

CREATE TABLE IF NOT EXISTS public.users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'staff',
  business_id TEXT REFERENCES public.businesses(id) ON DELETE SET NULL,
  branch_id TEXT,
  department_id TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  needs_onboarding BOOLEAN NOT NULL DEFAULT FALSE,
  payout_method TEXT NOT NULL DEFAULT 'momo',
  momo_network TEXT NOT NULL DEFAULT 'MTN',
  momo_number TEXT NOT NULL DEFAULT '',
  bank_name TEXT NOT NULL DEFAULT '',
  bank_account TEXT NOT NULL DEFAULT '',
  bank_account_name TEXT NOT NULL DEFAULT '',
  region TEXT NOT NULL DEFAULT 'Central',
  district TEXT NOT NULL DEFAULT '',
  ghana_post_gps TEXT NOT NULL DEFAULT '',
  permissions JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_users_business_id ON public.users(business_id);
CREATE INDEX IF NOT EXISTS idx_users_role ON public.users(role);

CREATE TABLE IF NOT EXISTS public.board_members (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  photo_url TEXT,
  sort_order INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. CRM, Suppliers & Catalog
CREATE TABLE IF NOT EXISTS public.customers (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  ghana_post_gps TEXT NOT NULL DEFAULT '',
  customer_type TEXT NOT NULL DEFAULT 'regular',
  debt_limit NUMERIC(12,2) NOT NULL DEFAULT 200,
  balance NUMERIC(12,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_customers_business_id ON public.customers(business_id);

CREATE TABLE IF NOT EXISTS public.suppliers (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  contact_person TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT '',
  balance_owed NUMERIC(12,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_suppliers_business_id ON public.suppliers(business_id);

CREATE TABLE IF NOT EXISTS public.supplier_payments (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  supplier_id TEXT NOT NULL REFERENCES public.suppliers(id) ON DELETE CASCADE,
  amount NUMERIC(12,2) NOT NULL,
  method TEXT NOT NULL DEFAULT 'cash',
  money_account_id TEXT,
  reference TEXT NOT NULL DEFAULT '',
  payment_date TEXT NOT NULL,
  recorded_by TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_supplier_payments_business_id ON public.supplier_payments(business_id);

CREATE TABLE IF NOT EXISTS public.items (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  sku TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '',
  unit TEXT NOT NULL DEFAULT 'piece',
  unit_price NUMERIC(12,2) NOT NULL DEFAULT 0,
  designer_price NUMERIC(12,2),
  cost_price NUMERIC(12,2) NOT NULL DEFAULT 0,
  taxable BOOLEAN NOT NULL DEFAULT FALSE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (business_id, sku)
);
CREATE INDEX IF NOT EXISTS idx_items_business_id ON public.items(business_id);

-- 5. Sales, Quotations, Invoices, Payments & Reviews
CREATE TABLE IF NOT EXISTS public.quotations (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  quote_number TEXT NOT NULL,
  customer_id TEXT,
  customer_name TEXT NOT NULL,
  issue_date TEXT NOT NULL,
  valid_until TEXT NOT NULL,
  lines JSONB NOT NULL DEFAULT '[]'::jsonb,
  subtotal NUMERIC(12,2) NOT NULL DEFAULT 0,
  tax_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  total NUMERIC(12,2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft',
  notes TEXT NOT NULL DEFAULT '',
  UNIQUE (business_id, quote_number)
);
CREATE INDEX IF NOT EXISTS idx_quotations_business_id ON public.quotations(business_id);

CREATE TABLE IF NOT EXISTS public.invoices (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  invoice_number TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL DEFAULT '',
  issue_date TEXT NOT NULL,
  due_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'sent',
  subtotal NUMERIC(12,2) NOT NULL DEFAULT 0,
  vat_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  discount NUMERIC(12,2) NOT NULL DEFAULT 0,
  total NUMERIC(12,2) NOT NULL DEFAULT 0,
  paid_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  payment_terms TEXT NOT NULL DEFAULT '',
  qr_token TEXT,
  review_token TEXT,
  last_debtor_sms_date TEXT,
  notes TEXT NOT NULL DEFAULT '',
  lines JSONB NOT NULL DEFAULT '[]'::jsonb,
  UNIQUE (business_id, invoice_number)
);
CREATE INDEX IF NOT EXISTS idx_invoices_business_id ON public.invoices(business_id);
CREATE INDEX IF NOT EXISTS idx_invoices_customer_id ON public.invoices(customer_id);
CREATE INDEX IF NOT EXISTS idx_invoices_status ON public.invoices(status);

CREATE TABLE IF NOT EXISTS public.invoice_requests (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  request_number TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL DEFAULT '',
  customer_email TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  quantity NUMERIC(12,2) NOT NULL DEFAULT 1,
  estimated_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  preferred_date TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_invoice_requests_business_id ON public.invoice_requests(business_id);

CREATE TABLE IF NOT EXISTS public.payments (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  receipt_number TEXT NOT NULL,
  invoice_id TEXT NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
  invoice_number TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  amount NUMERIC(12,2) NOT NULL,
  method TEXT NOT NULL,
  money_account_id TEXT,
  reference TEXT NOT NULL DEFAULT '',
  payment_date TEXT,
  recorded_by TEXT NOT NULL DEFAULT '',
  paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_payments_business_id ON public.payments(business_id);
CREATE INDEX IF NOT EXISTS idx_payments_invoice_id ON public.payments(invoice_id);

CREATE TABLE IF NOT EXISTS public.service_reviews (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  invoice_id TEXT,
  invoice_number TEXT NOT NULL DEFAULT '',
  customer_name TEXT NOT NULL,
  rating INTEGER NOT NULL DEFAULT 5,
  comment TEXT NOT NULL DEFAULT '',
  published BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_service_reviews_business_id ON public.service_reviews(business_id);

-- 6. Operations & Inventory
CREATE TABLE IF NOT EXISTS public.print_jobs (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  job_number TEXT NOT NULL,
  customer_id TEXT,
  customer_name TEXT NOT NULL,
  customer_type TEXT NOT NULL DEFAULT 'regular',
  title TEXT NOT NULL,
  material TEXT NOT NULL DEFAULT 'flexy',
  width_ft NUMERIC(10,2) NOT NULL DEFAULT 0,
  height_ft NUMERIC(10,2) NOT NULL DEFAULT 0,
  area_sqft NUMERIC(10,2) NOT NULL DEFAULT 0,
  rate_per_sqft NUMERIC(10,2) NOT NULL DEFAULT 0,
  quantity INTEGER NOT NULL DEFAULT 1,
  finishing_fee NUMERIC(12,2) NOT NULL DEFAULT 0,
  total_price NUMERIC(12,2) NOT NULL DEFAULT 0,
  estimated_cost NUMERIC(12,2) NOT NULL DEFAULT 0,
  due_date TEXT,
  stage TEXT NOT NULL DEFAULT 'design',
  assigned_to TEXT NOT NULL DEFAULT '',
  invoice_id TEXT,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (business_id, job_number)
);
CREATE INDEX IF NOT EXISTS idx_print_jobs_business_id ON public.print_jobs(business_id);

CREATE TABLE IF NOT EXISTS public.stock_items (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  sku TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '',
  quantity_on_hand NUMERIC(12,2) NOT NULL DEFAULT 0,
  reorder_level NUMERIC(12,2) NOT NULL DEFAULT 0,
  unit TEXT NOT NULL DEFAULT 'unit',
  unit_cost NUMERIC(12,2) NOT NULL DEFAULT 0,
  UNIQUE (business_id, sku)
);
CREATE INDEX IF NOT EXISTS idx_stock_items_business_id ON public.stock_items(business_id);

CREATE TABLE IF NOT EXISTS public.stock_counts (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  lines JSONB NOT NULL DEFAULT '[]'::jsonb,
  recorded_by TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_stock_counts_business_id ON public.stock_counts(business_id);

CREATE TABLE IF NOT EXISTS public.purchase_orders (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  po_number TEXT NOT NULL,
  supplier_id TEXT,
  supplier_name TEXT NOT NULL,
  order_date TEXT NOT NULL,
  expected_date TEXT,
  total NUMERIC(12,2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'ordered',
  items_summary TEXT NOT NULL DEFAULT '',
  UNIQUE (business_id, po_number)
);
CREATE INDEX IF NOT EXISTS idx_purchase_orders_business_id ON public.purchase_orders(business_id);

-- 7. Finance, Accounting, MoMo, Loans & Daily Closings
CREATE TABLE IF NOT EXISTS public.money_accounts (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  provider TEXT NOT NULL DEFAULT '',
  account_number TEXT NOT NULL DEFAULT '',
  balance NUMERIC(14,2) NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_money_accounts_business_id ON public.money_accounts(business_id);

CREATE TABLE IF NOT EXISTS public.ledger_accounts (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  balance NUMERIC(14,2) NOT NULL DEFAULT 0,
  UNIQUE (business_id, code)
);
CREATE INDEX IF NOT EXISTS idx_ledger_accounts_business_id ON public.ledger_accounts(business_id);

CREATE TABLE IF NOT EXISTS public.expenses (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  amount NUMERIC(12,2) NOT NULL,
  account_code TEXT NOT NULL DEFAULT '6000',
  money_account_id TEXT,
  vendor TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_expenses_business_id ON public.expenses(business_id);
CREATE INDEX IF NOT EXISTS idx_expenses_date ON public.expenses(date);

CREATE TABLE IF NOT EXISTS public.daily_closings (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'submitted',
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  submitted_by TEXT NOT NULL DEFAULT '',
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (business_id, date)
);
CREATE INDEX IF NOT EXISTS idx_daily_closings_business_id ON public.daily_closings(business_id);

CREATE TABLE IF NOT EXISTS public.momo_journal (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  network TEXT NOT NULL DEFAULT 'MTN MoMo',
  entry_type TEXT NOT NULL,
  direction TEXT NOT NULL,
  amount NUMERIC(12,2) NOT NULL,
  fee NUMERIC(12,2) NOT NULL DEFAULT 0,
  counterparty TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  reference TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  recorded_by TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_momo_journal_business_id ON public.momo_journal(business_id);

CREATE TABLE IF NOT EXISTS public.momo_balances (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  network TEXT NOT NULL DEFAULT 'MTN MoMo',
  opening_cash NUMERIC(14,2) NOT NULL DEFAULT 0,
  opening_float NUMERIC(14,2) NOT NULL DEFAULT 0,
  closing_cash NUMERIC(14,2) NOT NULL DEFAULT 0,
  closing_float NUMERIC(14,2) NOT NULL DEFAULT 0,
  commission_earned NUMERIC(12,2) NOT NULL DEFAULT 0,
  recorded_by TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_momo_balances_business_id ON public.momo_balances(business_id);

CREATE TABLE IF NOT EXISTS public.journal_entries (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  reference TEXT NOT NULL,
  memo TEXT NOT NULL DEFAULT '',
  lines JSONB NOT NULL DEFAULT '[]'::jsonb,
  archived BOOLEAN NOT NULL DEFAULT FALSE,
  created_by TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_journal_entries_business_id ON public.journal_entries(business_id);

CREATE TABLE IF NOT EXISTS public.business_loans (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  lender TEXT NOT NULL,
  principal NUMERIC(14,2) NOT NULL,
  interest_rate NUMERIC(6,2) NOT NULL DEFAULT 0,
  balance_remaining NUMERIC(14,2) NOT NULL DEFAULT 0,
  monthly_installment NUMERIC(12,2) NOT NULL DEFAULT 0,
  due_date TEXT,
  status TEXT NOT NULL DEFAULT 'active'
);
CREATE INDEX IF NOT EXISTS idx_business_loans_business_id ON public.business_loans(business_id);

-- 8. HR, Payroll & Staff Savings
CREATE TABLE IF NOT EXISTS public.employees (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  staff_code TEXT NOT NULL,
  full_name TEXT NOT NULL,
  role_title TEXT NOT NULL DEFAULT '',
  department TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  ssnit_number TEXT NOT NULL DEFAULT '',
  ghana_card TEXT NOT NULL DEFAULT '',
  tin_number TEXT NOT NULL DEFAULT '',
  bank_name TEXT NOT NULL DEFAULT '',
  bank_account TEXT NOT NULL DEFAULT '',
  momo_network TEXT NOT NULL DEFAULT 'MTN',
  momo_number TEXT NOT NULL DEFAULT '',
  base_salary NUMERIC(12,2) NOT NULL DEFAULT 0,
  allowances NUMERIC(12,2) NOT NULL DEFAULT 0,
  deductions NUMERIC(12,2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  hire_date TEXT,
  UNIQUE (business_id, staff_code)
);
CREATE INDEX IF NOT EXISTS idx_employees_business_id ON public.employees(business_id);

CREATE TABLE IF NOT EXISTS public.payroll_runs (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  period TEXT NOT NULL,
  run_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  total_gross NUMERIC(14,2) NOT NULL DEFAULT 0,
  total_ssnit_employee NUMERIC(14,2) NOT NULL DEFAULT 0,
  total_ssnit_employer NUMERIC(14,2) NOT NULL DEFAULT 0,
  total_paye NUMERIC(14,2) NOT NULL DEFAULT 0,
  total_net NUMERIC(14,2) NOT NULL DEFAULT 0,
  lines JSONB NOT NULL DEFAULT '[]'::jsonb
);
CREATE INDEX IF NOT EXISTS idx_payroll_runs_business_id ON public.payroll_runs(business_id);

CREATE TABLE IF NOT EXISTS public.hr_records (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  record_type TEXT NOT NULL, -- attendance | leave | letter | resignation | loan | pay_item | savings_deposit | savings_withdrawal
  employee_id TEXT,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_hr_records_business_id ON public.hr_records(business_id);
CREATE INDEX IF NOT EXISTS idx_hr_records_type ON public.hr_records(record_type);

-- 9. Recruitment, Apprenticeships, Vouchers & Notifications
CREATE TABLE IF NOT EXISTS public.vacancies (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  department TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  employment_type TEXT NOT NULL DEFAULT 'Full-time',
  salary_range TEXT NOT NULL DEFAULT '',
  closing_date TEXT,
  summary TEXT NOT NULL DEFAULT '',
  requirements JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'open'
);
CREATE INDEX IF NOT EXISTS idx_vacancies_business_id ON public.vacancies(business_id);

CREATE TABLE IF NOT EXISTS public.job_applications (
  id TEXT PRIMARY KEY,
  vacancy_id TEXT NOT NULL REFERENCES public.vacancies(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'submitted',
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_job_applications_vacancy_id ON public.job_applications(vacancy_id);

CREATE TABLE IF NOT EXISTS public.apprenticeship_programmes (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  duration TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  intake_label TEXT NOT NULL DEFAULT '',
  fee NUMERIC(12,2) NOT NULL DEFAULT 0,
  form_fee NUMERIC(12,2) NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'GHS',
  status TEXT NOT NULL DEFAULT 'open',
  payload JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS idx_app_programmes_business_id ON public.apprenticeship_programmes(business_id);

CREATE TABLE IF NOT EXISTS public.apprenticeship_applications (
  id TEXT PRIMARY KEY,
  programme_id TEXT NOT NULL REFERENCES public.apprenticeship_programmes(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  access_code TEXT,
  status TEXT NOT NULL DEFAULT 'submitted',
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_app_applications_programme_id ON public.apprenticeship_applications(programme_id);

CREATE TABLE IF NOT EXISTS public.apprenticeship_vouchers (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  programme_id TEXT NOT NULL REFERENCES public.apprenticeship_programmes(id) ON DELETE CASCADE,
  serial_number TEXT NOT NULL UNIQUE,
  pin_code TEXT NOT NULL,
  buyer_name TEXT NOT NULL,
  buyer_phone TEXT NOT NULL,
  buyer_email TEXT NOT NULL DEFAULT '',
  amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'GHS',
  payment_reference TEXT,
  status TEXT NOT NULL DEFAULT 'unused',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_app_vouchers_business_id ON public.apprenticeship_vouchers(business_id);

CREATE TABLE IF NOT EXISTS public.inquiries (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'new',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  user_name TEXT NOT NULL,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs(created_at DESC);

CREATE TABLE IF NOT EXISTS public.email_notifications (
  id TEXT PRIMARY KEY,
  business_id TEXT REFERENCES public.businesses(id) ON DELETE CASCADE,
  recipient TEXT NOT NULL,
  subject TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'sent',
  detail TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_email_notifications_business_id ON public.email_notifications(business_id);

-- 10. Row Level Security (RLS) — Deny direct public/anon browser access by default.
-- All authenticated application access runs through the Express backend using
-- SUPABASE_SERVICE_ROLE_KEY (which enforces session auth, multi-business isolation, and RBAC).
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'ggap_app_state',
    'ggap_health_checks',
    'businesses',
    'branches',
    'departments',
    'users',
    'board_members',
    'customers',
    'suppliers',
    'supplier_payments',
    'items',
    'quotations',
    'invoices',
    'invoice_requests',
    'payments',
    'service_reviews',
    'print_jobs',
    'stock_items',
    'stock_counts',
    'purchase_orders',
    'money_accounts',
    'ledger_accounts',
    'expenses',
    'daily_closings',
    'momo_journal',
    'momo_balances',
    'journal_entries',
    'business_loans',
    'employees',
    'payroll_runs',
    'hr_records',
    'vacancies',
    'job_applications',
    'apprenticeship_programmes',
    'apprenticeship_applications',
    'apprenticeship_vouchers',
    'inquiries',
    'audit_logs',
    'email_notifications'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon, authenticated;', tbl);
    EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role;', tbl);
  END LOOP;
END;
$$;

-- Optional Supabase Storage bucket for uploaded files (CVs, logos, passport photos)
INSERT INTO storage.buckets (id, name, public)
VALUES ('ggap-uploads', 'ggap-uploads', FALSE)
ON CONFLICT (id) DO NOTHING;

-- Immediately refresh Supabase PostgREST schema cache so new tables are visible right away
NOTIFY pgrst, 'reload schema';
