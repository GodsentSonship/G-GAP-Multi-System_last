-- G'GAP Multi-System PostgreSQL Schema (compatible with Supabase & Neon PostgreSQL)
-- RECOMMENDED: Run supabase/migrations/001_complete_schema_and_rls.sql in Supabase SQL Editor
-- for the full 40-table schema, indexes, foreign keys, and strict Row Level Security policies.

CREATE TABLE IF NOT EXISTS public.ggap_app_state (
  id TEXT PRIMARY KEY DEFAULT 'primary',
  payload JSONB NOT NULL,
  version BIGINT NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.ggap_app_state ADD COLUMN IF NOT EXISTS version BIGINT NOT NULL DEFAULT 1;
ALTER TABLE public.ggap_app_state ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ggap_app_state FROM anon, authenticated;

CREATE TABLE IF NOT EXISTS public.ggap_health_checks (
  id TEXT PRIMARY KEY DEFAULT 'ping',
  checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  checked_by TEXT NOT NULL DEFAULT 'system'
);

ALTER TABLE public.ggap_health_checks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ggap_health_checks FROM anon, authenticated;

CREATE TABLE IF NOT EXISTS businesses (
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
  debt_limit NUMERIC(12,2) NOT NULL DEFAULT 200,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS branches (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  code TEXT NOT NULL DEFAULT '',
  manager_name TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  ghana_post_gps TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active'
);

CREATE TABLE IF NOT EXISTS departments (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  code TEXT NOT NULL DEFAULT '',
  head_name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active'
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'staff',
  business_id TEXT REFERENCES businesses(id) ON DELETE SET NULL,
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
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  ghana_post_gps TEXT NOT NULL DEFAULT '',
  customer_type TEXT NOT NULL DEFAULT 'retail',
  debt_limit NUMERIC(12,2) NOT NULL DEFAULT 200,
  balance NUMERIC(12,2) NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS items (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  sku TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '',
  unit TEXT NOT NULL DEFAULT 'piece',
  unit_price NUMERIC(12,2) NOT NULL DEFAULT 0,
  designer_price NUMERIC(12,2),
  cost_price NUMERIC(12,2) NOT NULL DEFAULT 0,
  taxable BOOLEAN NOT NULL DEFAULT FALSE,
  active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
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
  qr_token TEXT,
  review_token TEXT,
  notes TEXT NOT NULL DEFAULT '',
  lines JSONB NOT NULL DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  receipt_number TEXT NOT NULL,
  invoice_id TEXT NOT NULL,
  invoice_number TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  amount NUMERIC(12,2) NOT NULL,
  method TEXT NOT NULL,
  reference TEXT NOT NULL DEFAULT '',
  paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS service_reviews (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  invoice_number TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  service_rating INTEGER NOT NULL,
  quality_rating INTEGER NOT NULL,
  timeliness_rating INTEGER NOT NULL,
  comments TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
