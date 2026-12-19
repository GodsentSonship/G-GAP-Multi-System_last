import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseAdminClient, getSupabaseServerConfig } from './supabase.ts';
import type { DatabaseState } from './store.ts';

const BATCH_SIZE = 200;

let cachedTableColumns: Map<string, Set<string>> | null = null;
let lastSchemaFetchAt = 0;
const SCHEMA_CACHE_TTL_MS = 10 * 60 * 1000;

const lastTableHashes = new Map<string, string>();
const syncedTableIds = new Map<string, Set<string>>();
const knownMissingColumns = new Map<string, Set<string>>();

function extractMissingColumnFromPgrst204(
  err: { code?: string; message?: string } | null | undefined
): string | null {
  if (!err || err.code !== 'PGRST204' || !err.message) return null;
  const match = err.message.match(/Could not find the '([^']+)' column/i);
  return match ? match[1] : null;
}

let lastSyncSummaryError: string | null = null;
let lastSyncErrorsByTable: Record<string, string> = {};
let lastSyncedAt: string | null = null;

export function getRelationalSyncStatus() {
  return {
    lastSyncedAt,
    lastError: lastSyncSummaryError,
    errorsByTable: { ...lastSyncErrorsByTable },
  };
}

function toIsoTimestamp(val?: string | null): string {
  if (val) {
    const ms = Date.parse(val);
    if (Number.isFinite(ms)) return new Date(ms).toISOString();
  }
  return new Date().toISOString();
}

function num(val: unknown, fallback = 0): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function str(val: unknown, fallback = ''): string {
  if (val === null || val === undefined) return fallback;
  return String(val);
}

function isMissingTableError(
  err: { code?: string; message?: string } | null | undefined,
  status?: number
): boolean {
  if (!err) return false;
  return status === 404 || err.code === '42P01' || err.code === 'PGRST205';
}

function formatErr(err: { code?: string; message?: string; details?: string } | null, status?: number): string {
  if (!err) return `HTTP ${status ?? 'unknown'}`;
  const code = err.code ? `[${err.code}] ` : '';
  const details = err.details ? ` (${err.details})` : '';
  return `${code}${err.message || `HTTP ${status}`}${details}`;
}

function hashRows(rows: Record<string, unknown>[]): string {
  return crypto.createHash('sha1').update(JSON.stringify(rows)).digest('hex');
}

interface UniqueConstraintSpec {
  cols: string[];
  mutateCol: string;
  isEmail?: boolean;
}

const TABLE_UNIQUE_CONSTRAINTS: Record<string, UniqueConstraintSpec> = {
  users: { cols: ['email'], mutateCol: 'email', isEmail: true },
  items: { cols: ['business_id', 'sku'], mutateCol: 'sku' },
  quotations: { cols: ['business_id', 'quote_number'], mutateCol: 'quote_number' },
  invoices: { cols: ['business_id', 'invoice_number'], mutateCol: 'invoice_number' },
  print_jobs: { cols: ['business_id', 'job_number'], mutateCol: 'job_number' },
  stock_items: { cols: ['business_id', 'sku'], mutateCol: 'sku' },
  purchase_orders: { cols: ['business_id', 'po_number'], mutateCol: 'po_number' },
  ledger_accounts: { cols: ['business_id', 'code'], mutateCol: 'code' },
  daily_closings: { cols: ['business_id', 'date'], mutateCol: 'date' },
  employees: { cols: ['business_id', 'staff_code'], mutateCol: 'staff_code' },
  apprenticeship_vouchers: { cols: ['serial_number'], mutateCol: 'serial_number' },
};

function shortIdHash(id: string): string {
  return crypto.createHash('sha1').update(id).digest('hex').slice(0, 6);
}

function appendUniqueSuffix(base: string, suffix: string, isEmail = false): string {
  const cleanBase = base.trim();
  if (isEmail) {
    const atIdx = cleanBase.indexOf('@');
    if (atIdx > 0) {
      return `${cleanBase.slice(0, atIdx)}+${suffix}${cleanBase.slice(atIdx)}`;
    }
  }
  return `${cleanBase}-${suffix}`;
}

function compositeKeyFromRow(row: Record<string, unknown>, cols: string[]): string {
  return cols.map((c) => str(row[c]).trim().toLowerCase()).join('::');
}

export function dedupeByComposite<T extends Record<string, unknown>>(
  rows: T[],
  keyFn: (row: T) => string,
  makeUniqueField?: { field: keyof T; idField?: keyof T; isEmail?: boolean }
): T[] {
  const seen = new Set<string>();
  return rows.map((row) => {
    const key = keyFn(row).toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      return row;
    }
    if (makeUniqueField) {
      const rawId = str(row[makeUniqueField.idField || ('id' as keyof T)]);
      const tail = rawId.replace(/[^a-zA-Z0-9]/g, '').slice(-6).toLowerCase();
      const baseSuffix = tail || shortIdHash(rawId || String(seen.size));
      const baseVal = str(row[makeUniqueField.field]);
      let attempt = 1;
      let candidate: T;
      let candidateKey: string;
      do {
        const suffix = attempt === 1 ? baseSuffix : `${baseSuffix}-${attempt}`;
        candidate = {
          ...row,
          [makeUniqueField.field]: appendUniqueSuffix(
            baseVal,
            suffix,
            Boolean(makeUniqueField.isEmail)
          ),
        };
        candidateKey = keyFn(candidate).toLowerCase();
        attempt += 1;
      } while (seen.has(candidateKey));
      seen.add(candidateKey);
      return candidate;
    }
    return row;
  });
}

async function getLiveTableColumns(force = false): Promise<Map<string, Set<string>> | null> {
  const now = Date.now();
  if (!force && cachedTableColumns && now - lastSchemaFetchAt < SCHEMA_CACHE_TTL_MS) {
    return cachedTableColumns;
  }
  const cfg = getSupabaseServerConfig();
  if (!cfg.url || !cfg.secretKey) return null;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8_000);
    const headers: Record<string, string> = {
      apikey: cfg.secretKey,
      Accept: 'application/openapi+json',
      ...(cfg.secretKey.startsWith('sb_secret_')
        ? {}
        : { Authorization: `Bearer ${cfg.secretKey}` }),
    };
    const res = await fetch(`${cfg.url}/rest/v1/`, { headers, signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return cachedTableColumns;
    const spec = (await res.json()) as {
      definitions?: Record<string, { properties?: Record<string, unknown> }>;
    };
    const map = new Map<string, Set<string>>();
    for (const [tableName, def] of Object.entries(spec.definitions || {})) {
      map.set(tableName, new Set(Object.keys(def.properties || {})));
    }
    cachedTableColumns = map;
    lastSchemaFetchAt = now;
    return map;
  } catch {
    return cachedTableColumns;
  }
}

function filterRowColumns(
  rows: Record<string, unknown>[],
  allowedCols?: Set<string>
): Record<string, unknown>[] {
  if (!allowedCols || allowedCols.size === 0) return rows;
  return rows.map((row) => {
    const filtered: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(row)) {
      if (allowedCols.has(k)) {
        filtered[k] = v;
      }
    }
    return filtered;
  });
}

interface TableSyncSpec {
  table: string;
  rows: Record<string, unknown>[];
  tier: 1 | 2 | 3;
}

function buildTableSpecs(state: DatabaseState): TableSyncSpec[] {
  const nowIso = new Date().toISOString();

  const businesses = Array.isArray(state.businesses) ? state.businesses : [];
  const validBizIds = new Set(businesses.map((b) => b.id));

  const customers = (Array.isArray(state.customers) ? state.customers : []).filter((c) =>
    validBizIds.has(c.businessId)
  );
  const customerPhoneById = new Map(customers.map((c) => [c.id, c.phone || '']));

  const suppliers = (Array.isArray(state.suppliers) ? state.suppliers : []).filter((s) =>
    validBizIds.has(s.businessId)
  );
  const validSupplierIds = new Set(suppliers.map((s) => s.id));

  const invoices = (Array.isArray(state.invoices) ? state.invoices : []).filter((i) =>
    validBizIds.has(i.businessId)
  );
  const validInvoiceIds = new Set(invoices.map((i) => i.id));

  const vacancies = (Array.isArray(state.vacancies) ? state.vacancies : []).filter((v) =>
    validBizIds.has(v.businessId)
  );
  const validVacancyIds = new Set(vacancies.map((v) => v.id));

  const appProgrammes = (
    Array.isArray(state.apprenticeshipProgrammes) ? state.apprenticeshipProgrammes : []
  ).filter((p) => validBizIds.has(p.businessId));
  const validProgrammeIds = new Set(appProgrammes.map((p) => p.id));

  // Tier 1: Independent tables
  const bizRows = businesses.map((b) => {
    const safeSms = b.smsSettings ? { ...b.smsSettings, apiKey: undefined } : {};
    const safePay = b.paymentSettings
      ? { ...b.paymentSettings, paystackSecretKey: undefined }
      : {};
    return {
      id: b.id,
      name: str(b.name, 'Business'),
      trading_name: str(b.tradingName),
      industry: str(b.industry, 'other'),
      registration_number: str(b.registrationNumber),
      tax_id: str(b.taxId),
      phone: str(b.phone),
      email: str(b.email),
      address: str(b.address),
      region: str(b.region, 'Central'),
      district: str(b.district),
      ghana_post_gps: str(b.ghanaPostGps),
      website: str(b.website),
      logo_url: str(b.logoUrl),
      currency: str(b.currency, 'GHS'),
      financial_year_start: str(b.financialYearStart, '2026-01-01'),
      slogan: str(b.slogan),
      mission_statement: str(b.missionStatement),
      vision_statement: str(b.visionStatement),
      description: str(b.description),
      status: str(b.status, 'active'),
      sav_price_per_sqft: num(b.savPricePerSqft, 3.5),
      flexy_price_per_sqft: num(b.flexyPricePerSqft, 4.0),
      sav_price_per_sqft_designer: num(b.savPricePerSqftDesigner, 2.6),
      flexy_price_per_sqft_designer: num(b.flexyPricePerSqftDesigner, 3.0),
      production_cost_percent: num(b.productionCostPercent, 74),
      production_cost_breakdown: Array.isArray(b.productionCostBreakdown)
        ? b.productionCostBreakdown
        : [],
      sms_settings: safeSms,
      payment_settings: safePay,
      debt_limit: num(b.debtLimit, 200),
      created_at: toIsoTimestamp(b.createdAt),
      updated_at: nowIso,
    };
  });

  const boardMemberRows = (Array.isArray(state.boardMembers) ? state.boardMembers : []).map(
    (m, idx) => ({
      id: m.id,
      name: str(m.name),
      title: str(m.role),
      bio: str(m.bio),
      photo_url: str(m.photoUrl) || null,
      sort_order: idx + 1,
    })
  );

  const inquiryRows = (Array.isArray(state.inquiries) ? state.inquiries : []).map((inq) => ({
    id: inq.id,
    name: str(inq.name),
    phone: str(inq.phone),
    email: str(inq.email),
    subject: str(inq.subject),
    message: str(inq.message),
    status: str(inq.status, 'new'),
    created_at: toIsoTimestamp(inq.createdAt),
  }));

  const auditLogRows = (Array.isArray(state.auditLogs) ? state.auditLogs : []).map((a) => ({
    id: a.id,
    user_id: str(a.userId, 'system'),
    user_name: str(a.userName, 'System'),
    action: str(a.action),
    entity: str(a.entity),
    detail: str(a.detail),
    created_at: toIsoTimestamp(a.createdAt),
  }));

  // Tier 2: Tables referencing businesses
  const branchRows = (Array.isArray(state.branches) ? state.branches : [])
    .filter((b) => validBizIds.has(b.businessId))
    .map((b, idx) => ({
      id: b.id,
      business_id: b.businessId,
      name: str(b.name),
      code: str(b.code),
      manager_name: str(b.managerName),
      phone: str(b.phone),
      address: str(b.address),
      ghana_post_gps: str(b.ghanaPostGps),
      is_main: idx === 0,
      status: str(b.status, 'active'),
    }));

  const departmentRows = (Array.isArray(state.departments) ? state.departments : [])
    .filter((d) => validBizIds.has(d.businessId))
    .map((d) => ({
      id: d.id,
      business_id: d.businessId,
      name: str(d.name),
      code: str(d.code),
      head_name: str(d.headName),
      status: str(d.status, 'active'),
    }));

  const userRows = dedupeByComposite(
    (Array.isArray(state.users) ? state.users : []).map((u) => ({
      id: u.id,
      email: str(u.email, `${u.id}@local`).trim().toLowerCase(),
      password_hash: str(u.passwordHash),
      full_name: str(u.fullName, 'User'),
      phone: str(u.phone),
      role: str(u.role, 'staff'),
      business_id: u.businessId && validBizIds.has(u.businessId) ? u.businessId : null,
      branch_id: u.branchId || null,
      department_id: u.departmentId || null,
      active: u.active !== false,
      needs_onboarding: Boolean(u.needsOnboarding),
      payout_method: str(u.payoutMethod, 'momo'),
      momo_network: str(u.momoNetwork, 'MTN'),
      momo_number: str(u.momoNumber),
      bank_name: str(u.bankName),
      bank_account: str(u.bankAccount),
      bank_account_name: str(u.bankAccountName),
      region: str(u.region, 'Central'),
      district: str(u.district),
      ghana_post_gps: str(u.ghanaPostGps),
      permissions: state.rolePermissions?.[u.role] || {},
      created_at: toIsoTimestamp(u.createdAt),
    })),
    (r) => str(r.email),
    { field: 'email', isEmail: true }
  );

  const customerRows = customers.map((c) => ({
    id: c.id,
    business_id: c.businessId,
    name: str(c.name, 'Customer'),
    phone: str(c.phone),
    email: str(c.email),
    address: str(c.address),
    ghana_post_gps: str(c.ghanaPostGps),
    customer_type: str(c.customerType || c.partyType, 'regular'),
    debt_limit: num(c.debtLimit, 200),
    balance: num(c.balance, 0),
    created_at: toIsoTimestamp(c.createdAt),
  }));

  const supplierRows = suppliers.map((s) => ({
    id: s.id,
    business_id: s.businessId,
    name: str(s.name),
    contact_person: str(s.contactPerson),
    phone: str(s.phone),
    email: str(s.email),
    category: str(s.category),
    balance_owed: 0,
  }));

  const itemRows = dedupeByComposite(
    (Array.isArray(state.items) ? state.items : [])
      .filter((it) => validBizIds.has(it.businessId))
      .map((it) => ({
        id: it.id,
        business_id: it.businessId,
        sku: str(it.code || it.id).trim() || it.id,
        name: str(it.name, 'Item'),
        category: str(it.category),
        unit: str(it.unit, 'piece'),
        unit_price: num(it.unitPrice, 0),
        designer_price:
          it.designerUnitPrice !== undefined && it.designerUnitPrice !== null
            ? num(it.designerUnitPrice, 0)
            : null,
        cost_price: num(it.costPrice, 0),
        taxable: num(it.taxRate, 0) > 0,
        active: it.status !== 'inactive',
      })),
    (r) => `${r.business_id}::${r.sku}`,
    { field: 'sku' }
  );

  const quotationRows = dedupeByComposite(
    (Array.isArray(state.quotations) ? state.quotations : [])
      .filter((q) => validBizIds.has(q.businessId))
      .map((q) => ({
        id: q.id,
        business_id: q.businessId,
        quote_number: str(q.quoteNumber || q.id).trim() || q.id,
        customer_id: q.customerId || null,
        customer_name: str(q.customerName, 'Customer'),
        issue_date: str(q.quoteDate, nowIso.slice(0, 10)),
        valid_until: str(q.expiryDate || q.quoteDate, nowIso.slice(0, 10)),
        lines: Array.isArray(q.lines) ? q.lines : [],
        subtotal: num(q.subtotal ?? q.total, 0),
        tax_amount: num(q.taxAmount, 0),
        total: num(q.total, 0),
        status: str(q.status, 'draft'),
        notes: str(q.notes),
      })),
    (r) => `${r.business_id}::${r.quote_number}`,
    { field: 'quote_number' }
  );

  const invoiceRows = dedupeByComposite(
    invoices.map((inv) => ({
      id: inv.id,
      business_id: inv.businessId,
      invoice_number: str(inv.invoiceNumber || inv.id).trim() || inv.id,
      customer_id: str(inv.customerId, 'walk-in'),
      customer_name: str(inv.customerName, 'Customer'),
      customer_phone: customerPhoneById.get(inv.customerId) || '',
      issue_date: str(inv.issueDate, nowIso.slice(0, 10)),
      due_date: str(inv.dueDate || inv.issueDate, nowIso.slice(0, 10)),
      status: str(inv.status, 'sent'),
      subtotal: num(inv.subtotal, 0),
      vat_amount: num(inv.taxAmount ?? inv.vatAmount, 0),
      discount: num(inv.discountTotal, 0),
      total: num(inv.total, 0),
      paid_amount: num(inv.paidAmount, 0),
      payment_terms: str(inv.jobReference || inv.subject),
      qr_token: inv.qrToken || null,
      review_token: inv.reviewToken || null,
      last_debtor_sms_date: inv.lastDebtorSmsDate || null,
      notes: str(inv.notes),
      lines: Array.isArray(inv.lines) ? inv.lines : [],
    })),
    (r) => `${r.business_id}::${r.invoice_number}`,
    { field: 'invoice_number' }
  );

  const invoiceRequestRows = (
    Array.isArray(state.invoiceRequests) ? state.invoiceRequests : []
  )
    .filter((ir) => validBizIds.has(ir.businessId))
    .map((ir) => ({
      id: ir.id,
      business_id: ir.businessId,
      request_number: ir.id,
      customer_name: str(ir.customerName, 'Customer'),
      customer_phone: str(ir.customerPhone),
      customer_email: str(ir.customerEmail),
      description:
        Array.isArray(ir.lines) && ir.lines.length > 0
          ? ir.lines.map((l) => `${l.quantity}x ${l.description}`).join('; ')
          : str(ir.notes),
      quantity: Array.isArray(ir.lines)
        ? ir.lines.reduce((s, l) => s + num(l.quantity, 1), 0) || 1
        : 1,
      estimated_amount: num(ir.total, 0),
      preferred_date: null,
      status: str(ir.status, 'pending'),
      created_at: toIsoTimestamp(ir.createdAt),
    }));

  const serviceReviewRows = (Array.isArray(state.serviceReviews) ? state.serviceReviews : [])
    .filter((sr) => validBizIds.has(sr.businessId))
    .map((sr) => {
      const avg = Math.round(
        (num(sr.serviceRating, 5) + num(sr.qualityRating, 5) + num(sr.timelinessRating, 5)) / 3
      );
      return {
        id: sr.id,
        business_id: sr.businessId,
        invoice_id: sr.invoiceId || null,
        invoice_number: str(sr.invoiceNumber),
        customer_name: str(sr.customerName, 'Customer'),
        rating: Math.min(5, Math.max(1, avg || 5)),
        comment: str(sr.comments),
        published: true,
        created_at: toIsoTimestamp(sr.submittedAt),
      };
    });

  const printJobRows = dedupeByComposite(
    (Array.isArray(state.printJobs) ? state.printJobs : [])
      .filter((j) => validBizIds.has(j.businessId))
      .map((j) => {
        const w = num(j.widthFt, 0);
        const h = num(j.heightFt, 0);
        const area = Math.round(w * h * 100) / 100;
        const qty = Math.max(1, Math.round(num(j.quantity, 1)));
        const base = num(j.baseAmount ?? j.quotedAmount, 0);
        const rate = area * qty > 0 ? Math.round((base / (area * qty)) * 100) / 100 : 0;
        return {
          id: j.id,
          business_id: j.businessId,
          job_number: str(j.jobNumber || j.id).trim() || j.id,
          customer_id: j.customerId || null,
          customer_name: str(j.customerName, 'Customer'),
          customer_type: j.isDesignerRate ? 'designer' : 'regular',
          title: str(j.title, 'Print Job'),
          material: str(j.material, 'flexy'),
          width_ft: w,
          height_ft: h,
          area_sqft: area,
          rate_per_sqft: rate,
          quantity: qty,
          finishing_fee: num(j.taxAmount, 0),
          total_price: num(j.quotedAmount, 0),
          estimated_cost: 0,
          due_date: j.dueDate || null,
          stage: str(j.status, 'new'),
          assigned_to: str(j.assignedEmployeeName),
          invoice_id: null,
          notes: str(j.notes),
          created_at: toIsoTimestamp(j.createdAt),
        };
      }),
    (r) => `${r.business_id}::${r.job_number}`,
    { field: 'job_number' }
  );

  const stockItemRows = dedupeByComposite(
    (Array.isArray(state.stockItems) ? state.stockItems : [])
      .filter((s) => validBizIds.has(s.businessId))
      .map((s) => ({
        id: s.id,
        business_id: s.businessId,
        sku: str(s.sku || s.id).trim() || s.id,
        name: str(s.name, 'Stock Item'),
        category: '',
        quantity_on_hand: num(s.quantityOnHand, 0),
        reorder_level: num(s.reorderLevel, 0),
        unit: str(s.unit, 'unit'),
        unit_cost: num(s.unitCost, 0),
      })),
    (r) => `${r.business_id}::${r.sku}`,
    { field: 'sku' }
  );

  const stockCountRows = (Array.isArray(state.stockCounts) ? state.stockCounts : [])
    .filter((sc) => validBizIds.has(sc.businessId))
    .map((sc) => ({
      id: sc.id,
      business_id: sc.businessId,
      date: str(sc.countDate, nowIso.slice(0, 10)),
      lines: Array.isArray(sc.lines) ? sc.lines : [],
      recorded_by: str(sc.recordedBy),
      notes: str(sc.notes),
      created_at: toIsoTimestamp(sc.createdAt),
    }));

  const purchaseOrderRows = dedupeByComposite(
    (Array.isArray(state.purchaseOrders) ? state.purchaseOrders : [])
      .filter((po) => validBizIds.has(po.businessId))
      .map((po) => ({
        id: po.id,
        business_id: po.businessId,
        po_number: str(po.poNumber || po.id).trim() || po.id,
        supplier_id: null,
        supplier_name: str(po.supplierName, 'Supplier'),
        order_date: str(po.orderDate, nowIso.slice(0, 10)),
        expected_date: null,
        total: num(po.totalAmount, 0),
        status: str(po.status, 'ordered'),
        items_summary: str(po.itemsSummary),
      })),
    (r) => `${r.business_id}::${r.po_number}`,
    { field: 'po_number' }
  );

  const moneyAccountRows = (Array.isArray(state.moneyAccounts) ? state.moneyAccounts : [])
    .filter((ma) => validBizIds.has(ma.businessId))
    .map((ma) => ({
      id: ma.id,
      business_id: ma.businessId,
      kind: str(ma.kind, 'cash'),
      name: str(ma.name, 'Account'),
      provider: str(ma.provider),
      account_number: str(ma.accountNumber),
      balance: num(ma.balance, 0),
    }));

  const ledgerAccountRows = dedupeByComposite(
    (Array.isArray(state.ledgerAccounts) ? state.ledgerAccounts : [])
      .filter((la) => validBizIds.has(la.businessId))
      .map((la) => ({
        id: la.id,
        business_id: la.businessId,
        code: str(la.code || la.id).trim() || la.id,
        name: str(la.name, 'Account'),
        type: str(la.type, 'asset'),
        balance: num(la.balance, 0),
      })),
    (r) => `${r.business_id}::${r.code}`,
    { field: 'code' }
  );

  const expenseRows = (Array.isArray(state.expenses) ? state.expenses : [])
    .filter((ex) => validBizIds.has(ex.businessId))
    .map((ex) => ({
      id: ex.id,
      business_id: ex.businessId,
      date: str(ex.date, nowIso.slice(0, 10)),
      category: str(ex.category),
      description: str(ex.description),
      amount: num(ex.amount, 0),
      account_code: str(ex.accountCode, '6000'),
      money_account_id: ex.moneyAccountId || null,
      vendor: str(ex.vendor),
      created_at: toIsoTimestamp(ex.createdAt),
    }));

  const dailyClosingRows = dedupeByComposite(
    (Array.isArray(state.dailyClosings) ? state.dailyClosings : [])
      .filter((dc) => validBizIds.has(dc.businessId))
      .map((dc) => ({
        id: dc.id,
        business_id: dc.businessId,
        date: str(dc.closingDate, nowIso.slice(0, 10)),
        status: dc.locked ? 'locked' : 'submitted',
        payload: dc as unknown as Record<string, unknown>,
        submitted_by: str(dc.closedBy),
        submitted_at: toIsoTimestamp(dc.createdAt),
      })),
    (r) => `${r.business_id}::${r.date}`,
    { field: 'date' }
  );

  const momoJournalRows = (Array.isArray(state.momoJournal) ? state.momoJournal : [])
    .filter((mj) => validBizIds.has(mj.businessId))
    .map((mj) => {
      const inflowCategories = new Set([
        'starting_capital',
        'added_capital',
        'cash_in',
        'commission',
        'other_income',
      ]);
      return {
        id: mj.id,
        business_id: mj.businessId,
        date: str(mj.entryDate, nowIso.slice(0, 10)),
        network: str(mj.network, 'MTN MoMo'),
        entry_type: str(mj.category, 'other_income'),
        direction: inflowCategories.has(mj.category) ? 'in' : 'out',
        amount: num(mj.amount, 0),
        fee: 0,
        counterparty: '',
        phone: '',
        reference: str(mj.entryNo),
        notes: str(mj.description),
        recorded_by: str(mj.recordedBy),
      };
    });

  const momoBalanceRows = (Array.isArray(state.momoBalances) ? state.momoBalances : [])
    .filter((mb) => validBizIds.has(mb.businessId))
    .map((mb) => ({
      id: mb.id,
      business_id: mb.businessId,
      date: str(mb.date, nowIso.slice(0, 10)),
      network: str(mb.network, 'MTN MoMo'),
      opening_cash: num(mb.openingCash, 0),
      opening_float: num(mb.openingFloat, 0),
      closing_cash: num(mb.closingCash, 0),
      closing_float: num(mb.closingFloat, 0),
      commission_earned: num(mb.commissionEarned, 0),
      recorded_by: str(mb.recordedBy),
    }));

  const allJournalEntries = [
    ...(Array.isArray(state.journalEntries) ? state.journalEntries : []).map((je) => ({
      je,
      archived: false,
    })),
    ...(Array.isArray(state.archivedJournalEntries) ? state.archivedJournalEntries : []).map(
      (je) => ({
        je,
        archived: true,
      })
    ),
  ].filter(({ je }) => validBizIds.has(je.businessId));

  const journalEntryRows = allJournalEntries.map(({ je, archived }) => ({
    id: je.id,
    business_id: je.businessId,
    date: str(je.entryDate, nowIso.slice(0, 10)),
    reference: str(je.entryNo || je.id),
    memo: str(je.memo),
    lines: [
      { account: je.debitAccount, debit: num(je.amount, 0), credit: 0 },
      { account: je.creditAccount, debit: 0, credit: num(je.amount, 0) },
    ],
    archived,
    created_by: str(je.recordedBy),
    created_at: toIsoTimestamp(je.createdAt),
  }));

  const businessLoanRows = (Array.isArray(state.businessLoans) ? state.businessLoans : [])
    .filter((bl) => validBizIds.has(bl.businessId))
    .map((bl) => ({
      id: bl.id,
      business_id: bl.businessId,
      lender: str(bl.lender, 'Lender'),
      principal: num(bl.principal, 0),
      interest_rate: num(bl.interestRate, 0),
      balance_remaining: num(bl.balanceRemaining, 0),
      monthly_installment: num(bl.monthlyInstallment, 0),
      due_date: bl.dueDate || null,
      status: str(bl.status, 'active'),
    }));

  const employeeRows = dedupeByComposite(
    (Array.isArray(state.employees) ? state.employees : [])
      .filter((e) => validBizIds.has(e.businessId))
      .map((e) => ({
        id: e.id,
        business_id: e.businessId,
        staff_code: str(e.staffNumber || e.id).trim() || e.id,
        full_name: str(e.fullName, 'Employee'),
        role_title: str(e.jobTitle),
        department: str(e.employmentType),
        phone: str(e.phone),
        email: str(e.email),
        ssnit_number: str(e.ssnitNumber),
        ghana_card: str(e.ghanaCardNumber),
        tin_number: str(e.tinNumber),
        bank_name: str(e.bankName),
        bank_account: str(e.bankAccount),
        momo_network: str(e.momoNetwork, 'MTN'),
        momo_number: str(e.momoNumber),
        base_salary: num(e.basicSalary, 0),
        allowances: num(e.allowances, 0),
        deductions: num(e.savingsDeduction, 0),
        status: str(e.status, 'active'),
        hire_date: e.hireDate || null,
      })),
    (r) => `${r.business_id}::${r.staff_code}`,
    { field: 'staff_code' }
  );

  const payrollRunRows = (Array.isArray(state.payrollRuns) ? state.payrollRuns : [])
    .filter((pr) => validBizIds.has(pr.businessId))
    .map((pr) => ({
      id: pr.id,
      business_id: pr.businessId,
      period: str(pr.monthLabel, 'Period'),
      run_date: str(pr.runDate, nowIso.slice(0, 10)),
      status: str(pr.status, 'draft'),
      total_gross: num(pr.totalGross, 0),
      total_ssnit_employee: num(pr.totalSsnitEmployee, 0),
      total_ssnit_employer: num(pr.totalSsnitEmployer, 0),
      total_paye: num(pr.totalPaye, 0),
      total_net: num(pr.totalNet, 0),
      lines: Array.isArray(pr.items) ? pr.items : [],
    }));

  const hrRecordRows: Record<string, unknown>[] = [];
  const pushHr = (
    prefix: string,
    recordType: string,
    list: unknown[] | undefined,
    getMeta: (r: Record<string, unknown>) => {
      id: string;
      businessId: string;
      employeeId?: string | null;
      createdAt?: string;
    }
  ) => {
    if (!Array.isArray(list)) return;
    for (const raw of list) {
      const rec = raw as Record<string, unknown>;
      const meta = getMeta(rec);
      if (!meta.id || !validBizIds.has(meta.businessId)) continue;
      hrRecordRows.push({
        id: `${prefix}:${meta.id}`,
        business_id: meta.businessId,
        record_type: recordType,
        employee_id: meta.employeeId || null,
        payload: rec,
        created_at: toIsoTimestamp(meta.createdAt),
      });
    }
  };
  pushHr('att', 'attendance', state.attendanceRecords, (r) => ({
    id: str(r.id),
    businessId: str(r.businessId),
    employeeId: str(r.employeeId) || null,
    createdAt: str(r.date),
  }));
  pushHr('lv', 'leave', state.leaveRequests, (r) => ({
    id: str(r.id),
    businessId: str(r.businessId),
    employeeId: str(r.employeeId) || null,
    createdAt: str(r.createdAt),
  }));
  pushHr('ltr', 'letter', state.hrLetters, (r) => ({
    id: str(r.id),
    businessId: str(r.businessId),
    createdAt: str(r.createdAt),
  }));
  pushHr('res', 'resignation', state.resignations, (r) => ({
    id: str(r.id),
    businessId: str(r.businessId),
    employeeId: str(r.employeeId) || null,
    createdAt: str(r.noticeDate),
  }));
  pushHr('loan', 'loan', state.staffLoans, (r) => ({
    id: str(r.id),
    businessId: str(r.businessId),
    employeeId: str(r.employeeId) || null,
    createdAt: str(r.createdAt),
  }));
  pushHr('pi', 'pay_item', state.payItems, (r) => ({
    id: str(r.id),
    businessId: str(r.businessId),
    createdAt: str(r.createdAt),
  }));
  pushHr('sdep', 'savings_deposit', state.savingsDeposits, (r) => ({
    id: str(r.id),
    businessId: str(r.businessId),
    employeeId: str(r.employeeId) || null,
    createdAt: str(r.createdAt),
  }));
  pushHr('swd', 'savings_withdrawal', state.savingsWithdrawals, (r) => ({
    id: str(r.id),
    businessId: str(r.businessId),
    employeeId: str(r.employeeId) || null,
    createdAt: str(r.createdAt),
  }));
  pushHr('paye', 'paye_payment', state.payePayments, (r) => ({
    id: str(r.id),
    businessId: str(r.businessId),
    createdAt: str(r.createdAt),
  }));
  pushHr('ssnit', 'ssnit_payment', state.ssnitPayments, (r) => ({
    id: str(r.id),
    businessId: str(r.businessId),
    createdAt: str(r.createdAt),
  }));

  const vacancyRows = vacancies.map((v) => ({
    id: v.id,
    business_id: v.businessId,
    title: str(v.title, 'Vacancy'),
    department: str(v.department),
    location: str(v.location),
    employment_type: str(v.employmentType, 'Full-time'),
    salary_range:
      v.salaryMin || v.salaryMax
        ? `${num(v.salaryMin, 0)} - ${num(v.salaryMax, 0)}`
        : v.proposedSalary
        ? String(v.proposedSalary)
        : '',
    closing_date: v.closingDate || null,
    summary: str(v.summary),
    requirements: v.requirements ? [v.requirements] : [],
    status: str(v.status, v.published ? 'open' : 'draft'),
  }));

  const appProgrammeRows = appProgrammes.map((p) => ({
    id: p.id,
    business_id: p.businessId,
    title: str(p.title, 'Programme'),
    duration: str(p.durationLabel),
    location: str(p.department),
    intake_label: str(p.startDate),
    fee: num(p.tuitionFee, 0),
    form_fee: num(p.formPrice, 0),
    currency: 'GHS',
    status: str(p.status, p.published ? 'open' : 'draft'),
    payload: p as unknown as Record<string, unknown>,
  }));

  const emailNotifRows = (Array.isArray(state.emailNotifications) ? state.emailNotifications : [])
    .filter((en) => !en.businessId || validBizIds.has(en.businessId))
    .map((en) => ({
      id: en.id,
      business_id: en.businessId && validBizIds.has(en.businessId) ? en.businessId : null,
      recipient: str(en.to),
      subject: str(en.subject),
      status: str(en.status, 'sent'),
      detail: str(en.detail),
      created_at: toIsoTimestamp(en.createdAt),
    }));

  // Tier 3: Tables referencing Tier 2 records
  const supplierPaymentRows = (
    Array.isArray(state.supplierPayments) ? state.supplierPayments : []
  )
    .filter((sp) => validBizIds.has(sp.businessId) && validSupplierIds.has(sp.supplierId))
    .map((sp) => ({
      id: sp.id,
      business_id: sp.businessId,
      supplier_id: sp.supplierId,
      amount: num(sp.amount, 0),
      method: 'mobile_money',
      money_account_id: sp.moneyAccountId || null,
      reference: str(sp.reference),
      payment_date: str(sp.paymentDate, nowIso.slice(0, 10)),
      recorded_by: str(sp.recordedBy),
      created_at: toIsoTimestamp(sp.paidAt),
    }));

  const paymentRows = (Array.isArray(state.payments) ? state.payments : [])
    .filter((p) => validBizIds.has(p.businessId) && validInvoiceIds.has(p.invoiceId))
    .map((p) => ({
      id: p.id,
      business_id: p.businessId,
      receipt_number: str(p.receiptNumber || p.id),
      invoice_id: p.invoiceId,
      invoice_number: str(p.invoiceNumber),
      customer_name: str(p.customerName, 'Customer'),
      amount: num(p.amount, 0),
      method: str(p.method, 'cash'),
      money_account_id: p.moneyAccountId || null,
      reference: str(p.reference),
      payment_date: str(p.paymentDate, nowIso.slice(0, 10)),
      recorded_by: '',
      paid_at: toIsoTimestamp(p.createdAt),
    }));

  const jobApplicationRows = (Array.isArray(state.jobApplications) ? state.jobApplications : [])
    .filter((ja) => validVacancyIds.has(ja.vacancyId))
    .map((ja) => {
      const { cvFileData: _skipCv, ...lightPayload } = ja;
      return {
        id: ja.id,
        vacancy_id: ja.vacancyId,
        full_name: str(ja.fullName, 'Applicant'),
        email: str(ja.email),
        phone: str(ja.phone),
        status: str(ja.status, 'submitted'),
        payload: lightPayload as unknown as Record<string, unknown>,
        created_at: toIsoTimestamp(ja.submittedAt),
      };
    });

  const appApplicationRows = (
    Array.isArray(state.apprenticeshipApplications) ? state.apprenticeshipApplications : []
  )
    .filter((aa) => validProgrammeIds.has(aa.programmeId))
    .map((aa) => ({
      id: aa.id,
      programme_id: aa.programmeId,
      full_name: str(aa.fullName, 'Applicant'),
      phone: str(aa.phone),
      email: str(aa.email),
      access_code: aa.accessCode || null,
      status: str(aa.status, 'submitted'),
      payload: aa as unknown as Record<string, unknown>,
      created_at: toIsoTimestamp(aa.submittedAt),
    }));

  const appVoucherRows = dedupeByComposite(
    (Array.isArray(state.apprenticeshipVouchers) ? state.apprenticeshipVouchers : [])
      .filter((v) => validBizIds.has(v.businessId) && validProgrammeIds.has(v.programmeId))
      .map((v) => ({
        id: v.id,
        business_id: v.businessId,
        programme_id: v.programmeId,
        serial_number: str(v.serialNumber || v.id).trim() || v.id,
        pin_code: str(v.pinCode),
        buyer_name: str(v.buyerName),
        buyer_phone: str(v.buyerPhone),
        buyer_email: str(v.buyerEmail),
        amount: num(v.amount, 0),
        currency: str(v.currency, 'GHS'),
        payment_reference: v.paymentReference || null,
        status: str(v.status, 'unused'),
        created_at: toIsoTimestamp(v.createdAt),
      })),
    (r) => str(r.serial_number),
    { field: 'serial_number' }
  );

  return [
    // Tier 1
    { table: 'businesses', rows: bizRows, tier: 1 },
    { table: 'board_members', rows: boardMemberRows, tier: 1 },
    { table: 'inquiries', rows: inquiryRows, tier: 1 },
    { table: 'audit_logs', rows: auditLogRows, tier: 1 },
    // Tier 2
    { table: 'branches', rows: branchRows, tier: 2 },
    { table: 'departments', rows: departmentRows, tier: 2 },
    { table: 'users', rows: userRows, tier: 2 },
    { table: 'customers', rows: customerRows, tier: 2 },
    { table: 'suppliers', rows: supplierRows, tier: 2 },
    { table: 'items', rows: itemRows, tier: 2 },
    { table: 'quotations', rows: quotationRows, tier: 2 },
    { table: 'invoices', rows: invoiceRows, tier: 2 },
    { table: 'invoice_requests', rows: invoiceRequestRows, tier: 2 },
    { table: 'service_reviews', rows: serviceReviewRows, tier: 2 },
    { table: 'print_jobs', rows: printJobRows, tier: 2 },
    { table: 'stock_items', rows: stockItemRows, tier: 2 },
    { table: 'stock_counts', rows: stockCountRows, tier: 2 },
    { table: 'purchase_orders', rows: purchaseOrderRows, tier: 2 },
    { table: 'money_accounts', rows: moneyAccountRows, tier: 2 },
    { table: 'ledger_accounts', rows: ledgerAccountRows, tier: 2 },
    { table: 'expenses', rows: expenseRows, tier: 2 },
    { table: 'daily_closings', rows: dailyClosingRows, tier: 2 },
    { table: 'momo_journal', rows: momoJournalRows, tier: 2 },
    { table: 'momo_balances', rows: momoBalanceRows, tier: 2 },
    { table: 'journal_entries', rows: journalEntryRows, tier: 2 },
    { table: 'business_loans', rows: businessLoanRows, tier: 2 },
    { table: 'employees', rows: employeeRows, tier: 2 },
    { table: 'payroll_runs', rows: payrollRunRows, tier: 2 },
    { table: 'hr_records', rows: hrRecordRows, tier: 2 },
    { table: 'vacancies', rows: vacancyRows, tier: 2 },
    { table: 'apprenticeship_programmes', rows: appProgrammeRows, tier: 2 },
    { table: 'email_notifications', rows: emailNotifRows, tier: 2 },
    // Tier 3
    { table: 'supplier_payments', rows: supplierPaymentRows, tier: 3 },
    { table: 'payments', rows: paymentRows, tier: 3 },
    { table: 'job_applications', rows: jobApplicationRows, tier: 3 },
    { table: 'apprenticeship_applications', rows: appApplicationRows, tier: 3 },
    { table: 'apprenticeship_vouchers', rows: appVoucherRows, tier: 3 },
  ];
}

async function fetchRemoteUniqueRows(
  client: SupabaseClient,
  table: string,
  spec: UniqueConstraintSpec,
  businessIds: string[]
): Promise<Record<string, unknown>[] | null> {
  const selectCols = Array.from(new Set(['id', ...spec.cols, spec.mutateCol])).join(',');
  const results: Record<string, unknown>[] = [];
  const pageSize = 1000;
  for (let offset = 0; ; offset += pageSize) {
    let query = client.from(table).select(selectCols).range(offset, offset + pageSize - 1);
    if (spec.cols.includes('business_id') && businessIds.length > 0) {
      query = query.in('business_id', businessIds);
    }
    const res = await query;
    if (res.error) return null;
    const page = (res.data || []) as unknown as Record<string, unknown>[];
    results.push(...page);
    if (page.length < pageSize) break;
  }
  return results;
}

/**
 * Resolves PostgreSQL 23505 unique-constraint conflicts against rows already
 * stored in Supabase under a different primary key `id`. Instead of deleting
 * conflicting rows (which would cascade-delete child FK rows like `payments`),
 * it safely frees the unique key by suffixing the remote row's unique column.
 */
async function resolveRemoteUniqueConflicts(
  client: SupabaseClient,
  table: string,
  chunk: Record<string, unknown>[],
  allCurrentIds: Set<string>,
  allowedCols?: Set<string>
): Promise<number> {
  const spec = TABLE_UNIQUE_CONSTRAINTS[table];
  if (!spec) return 0;
  if (allowedCols && spec.cols.some((c) => !allowedCols.has(c))) return 0;

  const bizIds = spec.cols.includes('business_id')
    ? Array.from(new Set(chunk.map((r) => str(r.business_id)).filter(Boolean)))
    : [];

  const remoteRows = await fetchRemoteUniqueRows(client, table, spec, bizIds);
  if (!remoteRows || remoteRows.length === 0) return 0;

  const remoteByKey = new Map<string, Record<string, unknown>[]>();
  const takenKeys = new Set<string>();
  for (const remote of remoteRows) {
    const key = compositeKeyFromRow(remote, spec.cols);
    takenKeys.add(key);
    const list = remoteByKey.get(key) || [];
    list.push(remote);
    remoteByKey.set(key, list);
  }
  for (const incoming of chunk) {
    takenKeys.add(compositeKeyFromRow(incoming, spec.cols));
  }

  let reconciled = 0;
  const updatedRemoteIds = new Set<string>();

  for (const incoming of chunk) {
    const incomingId = str(incoming.id);
    const key = compositeKeyFromRow(incoming, spec.cols);
    const matches = remoteByKey.get(key);
    if (!matches) continue;

    for (const remote of matches) {
      const remoteId = str(remote.id);
      if (!remoteId || remoteId === incomingId || updatedRemoteIds.has(remoteId)) continue;

      const tag = allCurrentIds.has(remoteId) ? 'tmp' : 'old';
      const baseVal = str(remote[spec.mutateCol]);
      const idToken = shortIdHash(remoteId);
      let attempt = 1;
      let nextVal = '';
      let nextKey = '';
      do {
        const suffix = attempt === 1 ? `${tag}-${idToken}` : `${tag}-${idToken}-${attempt}`;
        nextVal = appendUniqueSuffix(baseVal, suffix, spec.isEmail);
        nextKey = compositeKeyFromRow({ ...remote, [spec.mutateCol]: nextVal }, spec.cols);
        attempt += 1;
      } while (takenKeys.has(nextKey));

      const upd = await client
        .from(table)
        .update({ [spec.mutateCol]: nextVal })
        .eq('id', remoteId);
      if (!upd.error) {
        takenKeys.add(nextKey);
        updatedRemoteIds.add(remoteId);
        reconciled += 1;
      }
    }
  }

  return reconciled;
}

async function upsertSingleRowWithSuffixFallback(
  client: SupabaseClient,
  table: string,
  row: Record<string, unknown>,
  spec?: UniqueConstraintSpec
): Promise<{ ok: boolean; error?: string }> {
  const res = await client.from(table).upsert([row], { onConflict: 'id' });
  if (!res.error) return { ok: true };
  if (isMissingTableError(res.error, res.status)) return { ok: true };
  if (res.error.code !== '23505' || !spec) {
    return { ok: false, error: formatErr(res.error, res.status) };
  }

  const rowId = str(row.id);
  const baseVal = str(row[spec.mutateCol]);
  const idToken =
    rowId.replace(/[^a-zA-Z0-9]/g, '').slice(-6).toLowerCase() || shortIdHash(rowId || 'row');
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    const suffix = attempt === 1 ? idToken : `${idToken}-${attempt}`;
    const candidate = {
      ...row,
      [spec.mutateCol]: appendUniqueSuffix(baseVal, suffix, spec.isEmail),
    };
    const retry = await client.from(table).upsert([candidate], { onConflict: 'id' });
    if (!retry.error) {
      console.warn(
        `[DB] public.${table}: resolved 23505 on row ${rowId} by setting ${spec.mutateCol}=${String(candidate[spec.mutateCol])}`
      );
      return { ok: true };
    }
    if (retry.error.code !== '23505') {
      return { ok: false, error: formatErr(retry.error, retry.status) };
    }
  }
  return { ok: false, error: formatErr(res.error, res.status) };
}

async function upsertTableRows(
  client: SupabaseClient,
  table: string,
  rows: Record<string, unknown>[],
  allowedCols?: Set<string>,
  allCurrentIds?: Set<string>
): Promise<{ ok: boolean; skipped?: boolean; error?: string }> {
  const missingSet = knownMissingColumns.get(table) || new Set<string>();
  const stripMissing = (list: Record<string, unknown>[]) =>
    missingSet.size === 0
      ? list
      : list.map((row) => {
          const out: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(row)) {
            if (!missingSet.has(k)) out[k] = v;
          }
          return out;
        });

  let prepared = stripMissing(filterRowColumns(rows, allowedCols));
  const currentIds = allCurrentIds || new Set(rows.map((r) => str(r.id)).filter(Boolean));
  const spec = TABLE_UNIQUE_CONSTRAINTS[table];
  let firstError: string | undefined;

  for (let i = 0; i < prepared.length; i += BATCH_SIZE) {
    let chunk = prepared.slice(i, i + BATCH_SIZE);
    let res = await client.from(table).upsert(chunk, { onConflict: 'id' });

    // Automatically adapt if Supabase schema cache lacks an optional/legacy column (PGRST204)
    let strippedAttempts = 0;
    while (res.error && res.error.code === 'PGRST204' && strippedAttempts < 10) {
      const missingCol = extractMissingColumnFromPgrst204(res.error);
      if (!missingCol || missingSet.has(missingCol)) break;
      missingSet.add(missingCol);
      knownMissingColumns.set(table, missingSet);
      prepared = stripMissing(prepared);
      chunk = prepared.slice(i, i + BATCH_SIZE);
      strippedAttempts += 1;
      res = await client.from(table).upsert(chunk, { onConflict: 'id' });
    }

    if (!res.error) continue;
    if (isMissingTableError(res.error, res.status)) {
      return { ok: true, skipped: true };
    }

    if (res.error.code === '23505') {
      const reconciled = await resolveRemoteUniqueConflicts(
        client,
        table,
        chunk,
        currentIds,
        allowedCols
      );
      if (reconciled > 0) {
        console.warn(
          `[DB] public.${table}: reconciled ${reconciled} conflicting remote unique key(s) before retry.`
        );
      }
      const retryRes = await client.from(table).upsert(chunk, { onConflict: 'id' });
      if (!retryRes.error) continue;
      if (isMissingTableError(retryRes.error, retryRes.status)) {
        return { ok: true, skipped: true };
      }

      // Fall back to row-by-row so one colliding row never blocks the rest of the batch
      for (const row of chunk) {
        const single = await upsertSingleRowWithSuffixFallback(client, table, row, spec);
        if (!single.ok && !firstError) {
          firstError = single.error;
        }
      }
      continue;
    }

    return { ok: false, error: formatErr(res.error, res.status) };
  }

  return firstError ? { ok: false, error: firstError } : { ok: true };
}

async function fetchExistingIds(
  client: SupabaseClient,
  table: string,
  ids: string[]
): Promise<Set<string> | null> {
  const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
  if (uniqueIds.length === 0) return new Set();
  const found = new Set<string>();
  for (let i = 0; i < uniqueIds.length; i += BATCH_SIZE) {
    const res = await client
      .from(table)
      .select('id')
      .in('id', uniqueIds.slice(i, i + BATCH_SIZE));
    if (res.error) return null;
    for (const row of (res.data || []) as Array<{ id?: unknown }>) {
      if (row.id) found.add(String(row.id));
    }
  }
  return found;
}

/**
 * Mirrors every normalized entity collection from `DatabaseState` into its
 * corresponding `public.*` Supabase table in FK-safe dependency order.
 * Uses per-table SHA-1 change hashes so regular writes only push changed tables.
 */
export async function syncAllTablesToSupabase(
  state: DatabaseState,
  options?: { isInitialBackfill?: boolean; forceAll?: boolean }
): Promise<{ syncedTables: number; errors: Record<string, string> }> {
  const client = getSupabaseAdminClient();
  if (!client) return { syncedTables: 0, errors: {} };

  const isInitialBackfill = Boolean(options?.isInitialBackfill);
  const forceAll = Boolean(options?.forceAll || isInitialBackfill);
  const schemaCols = await getLiveTableColumns(forceAll);
  const specs = buildTableSpecs(state);

  const errors: Record<string, string> = {};
  let syncedTables = 0;

  // 1. Upsert in ascending FK tier order (1 -> 2 -> 3)
  for (const tier of [1, 2, 3] as const) {
    const tierSpecs = specs.filter((s) => s.tier === tier);
    for (const spec of tierSpecs) {
      if (schemaCols && !schemaCols.has(spec.table)) {
        continue; // table not created in this Supabase project
      }
      const nextHash = hashRows(spec.rows);
      const prevHash = lastTableHashes.get(spec.table);
      const currentIds = new Set(spec.rows.map((r) => str(r.id)).filter(Boolean));

      if (!forceAll && prevHash === nextHash) {
        continue;
      }

      let rowsToUpsert = spec.rows;
      let partialForMissingParent = false;

      if (spec.table === 'payments' && errors.invoices && rowsToUpsert.length > 0) {
        const existingInvIds = await fetchExistingIds(
          client,
          'invoices',
          rowsToUpsert.map((r) => str(r.invoice_id))
        );
        if (existingInvIds) {
          const filtered = rowsToUpsert.filter((r) => existingInvIds.has(str(r.invoice_id)));
          if (filtered.length < rowsToUpsert.length) {
            partialForMissingParent = true;
            rowsToUpsert = filtered;
          }
        }
      } else if (spec.table === 'supplier_payments' && errors.suppliers && rowsToUpsert.length > 0) {
        const existingSupIds = await fetchExistingIds(
          client,
          'suppliers',
          rowsToUpsert.map((r) => str(r.supplier_id))
        );
        if (existingSupIds) {
          const filtered = rowsToUpsert.filter((r) => existingSupIds.has(str(r.supplier_id)));
          if (filtered.length < rowsToUpsert.length) {
            partialForMissingParent = true;
            rowsToUpsert = filtered;
          }
        }
      }

      if (rowsToUpsert.length > 0) {
        const res = await upsertTableRows(
          client,
          spec.table,
          rowsToUpsert,
          schemaCols?.get(spec.table),
          currentIds
        );
        if (!res.ok && res.error) {
          errors[spec.table] = res.error;
          console.error(`[DB] public.${spec.table} sync failed: ${res.error}`);
          continue;
        }
        if (!res.skipped) {
          syncedTables += 1;
        }
      }

      if (isInitialBackfill) {
        syncedTableIds.set(spec.table, currentIds);
      }
      if (!partialForMissingParent) {
        lastTableHashes.set(spec.table, nextHash);
      }
    }
  }

  // 2. Delete only IDs explicitly removed in-app since last sync (reverse FK tier order 3 -> 2 -> 1)
  if (!isInitialBackfill) {
    for (const tier of [3, 2, 1] as const) {
      const tierSpecs = specs.filter((s) => s.tier === tier);
      for (const spec of tierSpecs) {
        if (schemaCols && !schemaCols.has(spec.table)) continue;
        if (errors[spec.table]) continue;
        const prevIds = syncedTableIds.get(spec.table);
        const currentIds = new Set(spec.rows.map((r) => str(r.id)).filter(Boolean));
        if (prevIds && prevIds.size > 0) {
          const removed = Array.from(prevIds).filter((id) => !currentIds.has(id));
          if (removed.length > 0) {
            for (let i = 0; i < removed.length; i += BATCH_SIZE) {
              const delRes = await client
                .from(spec.table)
                .delete()
                .in('id', removed.slice(i, i + BATCH_SIZE));
              if (delRes.error && !isMissingTableError(delRes.error, delRes.status)) {
                const msg = `delete: ${formatErr(delRes.error, delRes.status)}`;
                errors[spec.table] = msg;
                console.error(`[DB] public.${spec.table} delete sync failed: ${msg}`);
              }
            }
          }
        }
        syncedTableIds.set(spec.table, currentIds);
      }
    }
  }

  lastSyncErrorsByTable = errors;
  const errEntries = Object.entries(errors);
  lastSyncSummaryError =
    errEntries.length > 0
      ? errEntries
          .slice(0, 4)
          .map(([t, m]) => `public.${t}: ${m}`)
          .join(' | ')
      : null;
  lastSyncedAt = new Date().toISOString();

  if (isInitialBackfill) {
    console.log(
      `[DB] Relational Supabase backfill complete: synced ${syncedTables} non-empty tables` +
        (errEntries.length > 0 ? ` (${errEntries.length} warnings: ${lastSyncSummaryError})` : ' cleanly.')
    );
  }

  return { syncedTables, errors };
}

export const HEALTH_CHECK_TABLES = [
  'businesses',
  'branches',
  'departments',
  'users',
  'customers',
  'suppliers',
  'items',
  'quotations',
  'invoices',
  'payments',
  'print_jobs',
  'stock_items',
  'purchase_orders',
  'money_accounts',
  'ledger_accounts',
  'expenses',
  'journal_entries',
  'employees',
  'payroll_runs',
  'hr_records',
  'vacancies',
  'job_applications',
  'audit_logs',
] as const;

export async function fetchRelationalTableCounts(
  client: SupabaseClient
): Promise<Record<string, number | null>> {
  const results = await Promise.all(
    HEALTH_CHECK_TABLES.map(async (table) => {
      const res = await client.from(table).select('id', { count: 'exact', head: true });
      return [table, res.error ? null : (res.count ?? 0)] as const;
    })
  );
  return Object.fromEntries(results);
}
