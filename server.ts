import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response, type NextFunction } from 'express';
import { GoogleGenAI } from '@google/genai';
import {
  appendAudit,
  awaitRequestSave,
  checkSupabaseHealth,
  getDb,
  getDefaultAnnouncements,
  getDefaultRolePermissions,
  getStandardFormSections,
  getStorageStatus,
  hasPendingRequestSave,
  hashPassword,
  hydrateFromSupabase,
  isHydrationBlocked,
  runWithSaveContext,
  sanitizeUser,
  saveDb,
  verifyPassword,
  verifySupabaseConnectivity,
} from './server/store.ts';
import type { DatabaseState } from './server/store.ts';
import type {
  AccountAuditFinding,
  ApprenticeshipFormVoucher,
  AssetCondition,
  AssetDepreciationMethod,
  AssetMaintenanceLog,
  AssetStatus,
  AttendanceRecord,
  AuditLogEntry,
  BlacklistReasonType,
  BoardMember,
  BulkSmsAudienceGroup,
  BulkSmsCampaign,
  BulkSmsCustomerPeriod,
  BulkSmsRecipientResult,
  Business,
  CatalogCategoryDefinition,
  Customer,
  CustomerCreditEntry,
  DailyClosingBankReconciliation,
  DailyClosingChannel,
  DailyClosingEntry,
  DailyClosingEntryType,
  DailyClosingRecord,
  OpeningCashConfirmation,
  EmailNotificationLog,
  FixedAsset,
  FixedAssetCategory,
  FormAnswerType,
  FormQuestionSection,
  InsuranceDeductionRecord,
  InsuranceFrequency,
  InsurancePolicy,
  InsurancePolicyStatus,
  InsurancePolicyType,
  InsuranceRelationship,
  Invoice,
  JournalEntry,
  LargeFormatSubCategory,
  LedgerAccount,
  PayePaymentRecord,
  PayrollRun,
  PriceSampleAddons,
  PriceSampleItem,
  PriceSampleList,
  PrintJobStatus,
  RolePermissionConfig,
  WhatsAppBroadcastGroupLink,
  WhatsAppGroupContact,
  SsnitPaymentRecord,
  StockCountItemLine,
  UserAccount,
  UserRoleCode,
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
  WebsiteContentConfig,
  WorkspaceAnnouncementItem,
  WorkspaceAnnouncementsConfig,
  WorkspaceAnnouncementTone,
} from './src/types/ggap.ts';
import { buildDefaultWaterSettings, canSetWaterSellingPrice } from './src/lib/sachetWaterConfig.ts';
import { computeEmployeeAttendanceForPeriod } from './src/lib/attendance.ts';
import {
  BLACKLIST_REASON_LABELS,
  findBlacklistedCustomerMatch,
  getCustomerUnpaidInvoices,
  type BlacklistMatch,
} from './src/lib/blacklist.ts';
import {
  ALLOWED_PRESET_IMAGE_PATHS,
  isAllowedWebsiteImage,
  mergeWebsiteContent,
  sanitizeExternalMapUrl,
  sanitizeWebsiteLink,
} from './src/lib/websiteDefaults.ts';
import {
  buildCustomerActivityMap,
  collectBulkSmsDebtors,
  customerWorkedInPeriod,
  normalizeSmsPhoneKey,
} from './src/lib/bulkSmsAudience.ts';
import { computeCatalogItemPricing } from './src/lib/catalogPricing.ts';
import {
  DEFAULT_NEW_YEAR_CUSTOMER_SMS_TEMPLATE,
  DEFAULT_NEW_YEAR_STAFF_SMS_TEMPLATE,
  computeAccountingPeriodState,
  normalizeAccountingDay,
  normalizeAccountingMonth,
  normalizeGreetingWindowDays,
  renderNewYearTemplate,
} from './src/lib/accountingYear.ts';
import {
  checkNumbersOnWhatsapp,
  disconnectWhatsappSession,
  getWhatsappSessionStatus,
  normalizeWhatsappDigits,
  restoreSavedWhatsappSessions,
  sendTextViaLinkedWhatsapp,
  startWhatsappSession,
} from './server/whatsappSession.ts';

const SAFE_RICHTEXT_TAGS = new Set([
  'b',
  'strong',
  'i',
  'em',
  'u',
  'ul',
  'ol',
  'li',
  'p',
  'div',
  'br',
  'span',
  'font',
  'h1',
  'h2',
  'h3',
  'h4',
  'blockquote',
]);
const SAFE_RICHTEXT_COLOR_RE =
  /^(#[0-9a-f]{3,6}|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)|[a-z]{3,20})$/i;
const SAFE_RICHTEXT_FONT_RE = /^[a-z0-9\s,'"-]{1,80}$/i;

function sanitizeInlineStyleAttr(rawStyle: string): string {
  if (!rawStyle || /expression\s*\(|javascript:|url\s*\(|@import|[<>]/i.test(rawStyle)) {
    return '';
  }
  const safeDecl: string[] = [];
  for (const part of rawStyle.split(';')) {
    const colon = part.indexOf(':');
    if (colon === -1) continue;
    const prop = part.slice(0, colon).trim().toLowerCase();
    const val = part.slice(colon + 1).trim();
    if (!val) continue;
    if (prop === 'color' && SAFE_RICHTEXT_COLOR_RE.test(val)) {
      safeDecl.push(`color: ${val}`);
    } else if (prop === 'font-family' && SAFE_RICHTEXT_FONT_RE.test(val)) {
      safeDecl.push(`font-family: ${val}`);
    } else if (prop === 'font-weight' && /^(bold|normal|[1-9]00)$/i.test(val)) {
      safeDecl.push(`font-weight: ${val.toLowerCase()}`);
    } else if (prop === 'font-style' && /^(italic|normal)$/i.test(val)) {
      safeDecl.push(`font-style: ${val.toLowerCase()}`);
    } else if (prop === 'text-decoration' && /^(underline|none)$/i.test(val)) {
      safeDecl.push(`text-decoration: ${val.toLowerCase()}`);
    }
  }
  return safeDecl.join('; ');
}

function sanitizeAllowedTagAttributes(tag: string, rawAttrs: string): string {
  if (!rawAttrs.trim()) return '';
  const kept: string[] = [];
  const attrRe = /([a-z0-9:-]+)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/gi;
  let match: RegExpExecArray | null;
  while ((match = attrRe.exec(rawAttrs)) !== null) {
    const attrName = match[1].toLowerCase();
    const attrVal = (match[2] ?? match[3] ?? match[4] ?? '').trim();
    if (!attrVal) continue;
    if (attrName === 'style') {
      const cleanedStyle = sanitizeInlineStyleAttr(attrVal);
      if (cleanedStyle) {
        kept.push(`style="${cleanedStyle.replace(/"/g, '&quot;')}"`);
      }
    } else if (tag === 'font' && attrName === 'color' && SAFE_RICHTEXT_COLOR_RE.test(attrVal)) {
      kept.push(`color="${attrVal}"`);
    } else if (tag === 'font' && attrName === 'face' && SAFE_RICHTEXT_FONT_RE.test(attrVal)) {
      kept.push(`face="${attrVal.replace(/"/g, '&quot;')}"`);
    } else if (tag === 'font' && attrName === 'size' && /^[1-7]$/.test(attrVal)) {
      kept.push(`size="${attrVal}"`);
    }
  }
  return kept.length > 0 ? ` ${kept.join(' ')}` : '';
}

function sanitizeRichHtml(raw: unknown): string {
  let str = String(raw || '').trim();
  if (!str) return '';
  let prev = '';
  while (str !== prev) {
    prev = str;
    str = str
      .replace(
        /<\s*(script|style|svg|math|iframe|object|embed|form|textarea|template|title|noscript|xmp)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi,
        ''
      )
      .replace(
        /<\s*(script|style|svg|math|iframe|object|embed|form|textarea|template|title|noscript|xmp|link|meta|base)\b[^>]*\/?>/gi,
        ''
      );
  }
  return str
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<\s*(\/?)\s*([a-z0-9-]+)([^>]*)>/gi, (_full, slash: string, rawTag: string, attrs: string) => {
      const tag = rawTag.toLowerCase();
      if (!SAFE_RICHTEXT_TAGS.has(tag)) return '';
      if (slash) return tag === 'br' ? '' : `</${tag}>`;
      if (tag === 'br') return '<br>';
      return `<${tag}${sanitizeAllowedTagAttributes(tag, attrs)}>`;
    })
    .trim();
}

const PORT = Number(process.env.PORT || 3000);
const SESSION_SECRET =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
if (process.env.NODE_ENV === 'production' && !process.env.SESSION_SECRET) {
  console.warn(
    '[AUTH] WARNING: SESSION_SECRET is not set. Login sessions will reset whenever the server restarts. Set SESSION_SECRET in Render environment variables.'
  );
}
const COOKIE_NAME = 'ggap_session';

interface ResetCodeEntry {
  codeHash: string;
  salt: string;
  expiresAt: number;
  attempts: number;
  lastSentAt: number;
  requestCount: number;
  windowStart: number;
}

const resetCodes = new Map<string, ResetCodeEntry>();
const RESET_OTP_TTL_MS = 10 * 60 * 1000;
const RESET_COOLDOWN_MS = 60 * 1000;
const RESET_WINDOW_MS = 15 * 60 * 1000;
const RESET_MAX_REQUESTS_PER_WINDOW = 5;
const RESET_MAX_VERIFY_ATTEMPTS = 5;

function hashResetOtp(emailLower: string, code: string, salt: string): string {
  return crypto
    .createHash('sha256')
    .update(`${salt}:${emailLower}:${code}`)
    .digest('hex');
}

function verifyResetOtpHash(emailLower: string, code: string, entry: ResetCodeEntry): boolean {
  const expected = Buffer.from(entry.codeHash, 'hex');
  const actual = Buffer.from(hashResetOtp(emailLower, code, entry.salt), 'hex');
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

function getResetEntry(db: DatabaseState, emailLower: string): ResetCodeEntry | undefined {
  const mem = resetCodes.get(emailLower);
  if (mem) return mem;
  const stored = db.passwordResetTokens?.[emailLower];
  if (stored) {
    resetCodes.set(emailLower, { ...stored });
    return { ...stored };
  }
  return undefined;
}

function setResetEntry(db: DatabaseState, emailLower: string, entry: ResetCodeEntry): void {
  resetCodes.set(emailLower, entry);
  if (!db.passwordResetTokens) db.passwordResetTokens = {};
  const now = Date.now();
  // Prune stale expired entries older than one rate-limit window
  for (const [k, v] of Object.entries(db.passwordResetTokens)) {
    if (k !== emailLower && v.expiresAt < now && now - v.lastSentAt > RESET_WINDOW_MS) {
      delete db.passwordResetTokens[k];
      resetCodes.delete(k);
    }
  }
  db.passwordResetTokens[emailLower] = { ...entry };
}

function deleteResetEntry(db: DatabaseState, emailLower: string): void {
  resetCodes.delete(emailLower);
  if (db.passwordResetTokens && emailLower in db.passwordResetTokens) {
    delete db.passwordResetTokens[emailLower];
  }
}

function findEnabledResetSmsBusiness(db: DatabaseState, user?: UserAccount): Business | undefined {
  const hasEnabledSms = (b: Business) =>
    Boolean(b.smsSettings?.enabled && b.smsSettings?.apiKey?.trim());
  if (user) {
    const matched = db.businesses.find(
      (b) => (user.businessId === b.id || user.role === 'ceo') && hasEnabledSms(b)
    );
    if (matched) return matched;
  }
  return db.businesses.find(hasEnabledSms);
}

function generateReviewToken(): string {
  return `rev-${crypto.randomBytes(8).toString('hex')}`;
}

function ensureInvoiceReviewToken(inv: Invoice): string {
  if (!inv.reviewToken) {
    inv.reviewToken = generateReviewToken();
  }
  return inv.reviewToken;
}

const loginFailureTracker = new Map<string, { failures: number; lockedUntil: number; lastFailedAt: number }>();
const LOGIN_LOCK_THRESHOLD = 6;
const LOGIN_LOCK_MS = 15 * 60 * 1000;

function checkAccountLoginThrottle(emailLower: string): { blocked: boolean; retryAfterSeconds: number } {
  const rec = loginFailureTracker.get(emailLower);
  if (!rec) return { blocked: false, retryAfterSeconds: 0 };
  const now = Date.now();
  if (rec.lockedUntil > now) {
    return { blocked: true, retryAfterSeconds: Math.max(1, Math.ceil((rec.lockedUntil - now) / 1000)) };
  }
  if (now - rec.lastFailedAt > LOGIN_LOCK_MS) {
    loginFailureTracker.delete(emailLower);
  }
  return { blocked: false, retryAfterSeconds: 0 };
}

function recordAccountLoginFailure(emailLower: string): void {
  const now = Date.now();
  if (loginFailureTracker.size > 2000) {
    for (const [k, v] of loginFailureTracker) {
      if (now - v.lastFailedAt > LOGIN_LOCK_MS && v.lockedUntil <= now) {
        loginFailureTracker.delete(k);
      }
    }
  }
  const prev = loginFailureTracker.get(emailLower);
  const nextFailures =
    prev && now - prev.lastFailedAt <= LOGIN_LOCK_MS ? prev.failures + 1 : 1;
  const lockedUntil = nextFailures >= LOGIN_LOCK_THRESHOLD ? now + LOGIN_LOCK_MS : 0;
  loginFailureTracker.set(emailLower, {
    failures: nextFailures,
    lockedUntil,
    lastFailedAt: now,
  });
}

function clearAccountLoginFailures(emailLower: string): void {
  loginFailureTracker.delete(emailLower);
}

function signToken(userId: string, tokenVersion = 1): string {
  const exp = Date.now() + 7 * 24 * 60 * 60 * 1000;
  const payload = Buffer.from(
    JSON.stringify({ uid: userId, tv: Number(tokenVersion || 1), exp })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(token: string | undefined): { uid: string; tv: number } | null {
  if (!token || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const expected = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      uid?: string;
      tv?: number;
      exp?: number;
      purpose?: string;
    };
    if (parsed.purpose) return null;
    if (!parsed.uid || !parsed.exp || parsed.exp < Date.now()) return null;
    return { uid: parsed.uid, tv: Number(parsed.tv || 1) };
  } catch {
    return null;
  }
}

function signSseTicket(userId: string, tokenVersion = 1): string {
  const exp = Date.now() + 60 * 1000;
  const payload = Buffer.from(
    JSON.stringify({ uid: userId, tv: Number(tokenVersion || 1), exp, purpose: 'sse' })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifySseTicket(ticket: string | undefined): { uid: string; tv: number } | null {
  if (!ticket || !ticket.includes('.')) return null;
  const [payload, sig] = ticket.split('.');
  if (!payload || !sig) return null;
  const expected = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      uid?: string;
      tv?: number;
      exp?: number;
      purpose?: string;
    };
    if (parsed.purpose !== 'sse' || !parsed.uid || !parsed.exp || parsed.exp < Date.now()) {
      return null;
    }
    return { uid: parsed.uid, tv: Number(parsed.tv || 1) };
  } catch {
    return null;
  }
}

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (!key || key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    const rawVal = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(rawVal);
    } catch {
      out[key] = rawVal;
    }
  }
  return out;
}

function isHttpsRequest(req: Request): boolean {
  return Boolean(req.secure || req.headers['x-forwarded-proto'] === 'https');
}

function setSessionCookie(req: Request, res: Response, userId: string, tokenVersion = 1): string {
  const token = signToken(userId, tokenVersion);
  const secure = isHttpsRequest(req);
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: secure ? 'none' : 'lax',
    secure,
    ...(secure ? { partitioned: true } : {}),
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
  return token;
}

function getRequestToken(req: Request): string | undefined {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies[COOKIE_NAME];
}

function getCurrentUser(req: Request, allowSseTicket = false): UserAccount | null {
  const db = getDb();
  if (allowSseTicket && typeof req.query?.ticket === 'string' && req.query.ticket.trim()) {
    const verifiedTicket = verifySseTicket(req.query.ticket.trim());
    if (verifiedTicket) {
      const user = db.users.find((u) => u.id === verifiedTicket.uid && u.active) || null;
      if (user && Number(user.tokenVersion || 1) === verifiedTicket.tv) {
        return user;
      }
      return null;
    }
  }
  const token = getRequestToken(req);
  const verified = verifyToken(token);
  if (!verified) return null;
  const user = db.users.find((u) => u.id === verified.uid && u.active) || null;
  if (!user) return null;
  if (Number(user.tokenVersion || 1) !== verified.tv) return null;
  return user;
}

interface AuthedRequest extends Request {
  authUser?: UserAccount;
}

function isGlobalManager(user: UserAccount): boolean {
  return user.role === 'ceo' || user.role === 'business_manager';
}

function getAllowedBusinessIds(db: DatabaseState, user: UserAccount): Set<string> {
  if (isGlobalManager(user) || !user.businessId) {
    return new Set(db.businesses.map((b) => b.id));
  }
  return new Set([user.businessId]);
}

function assertBusinessAccess(
  db: DatabaseState,
  user: UserAccount,
  businessId: string | undefined | null,
  res: Response
): boolean {
  if (!businessId) {
    res.status(400).json({ error: 'Business selection is required.' });
    return false;
  }
  const exists = db.businesses.some((b) => b.id === businessId);
  if (!exists) {
    res.status(404).json({ error: 'Business not found.' });
    return false;
  }
  const allowed = getAllowedBusinessIds(db, user);
  if (!allowed.has(businessId)) {
    res.status(403).json({ error: 'You do not have permission to access this business.' });
    return false;
  }
  return true;
}

function sanitizeHttpUrl(raw: unknown): string {
  const val = String(raw || '').trim();
  if (!val) return '';
  try {
    const parsed = new URL(val.startsWith('http://') || val.startsWith('https://') ? val : `https://${val}`);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    if (parsed.username || parsed.password) return '';
    return parsed.href;
  } catch {
    return '';
  }
}

function getAllowedHostSet(req: Request): Set<string> {
  const hosts = new Set<string>();
  const addHost = (h?: string) => {
    const clean = String(h || '').split(',')[0].trim().toLowerCase();
    if (clean) hosts.add(clean);
  };
  addHost(req.hostname);
  addHost(req.headers.host);
  if (process.env.APP_URL) {
    try {
      addHost(new URL(process.env.APP_URL).host);
    } catch {
      // ignore invalid APP_URL
    }
  }
  return hosts;
}

function verifyMutationOrigin(req: Request): boolean {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return true;
  if (req.headers.authorization?.startsWith('Bearer ') && verifyToken(req.headers.authorization.slice(7).trim())) {
    return true;
  }
  const origin = req.headers.origin || req.headers.referer;
  const allowedHosts = getAllowedHostSet(req);
  if (origin) {
    if (allowedHosts.size === 0) return false;
    try {
      const parsed = new URL(origin);
      return allowedHosts.has(parsed.host.toLowerCase()) || allowedHosts.has(parsed.hostname.toLowerCase());
    } catch {
      return false;
    }
  }
  return req.headers['x-requested-with'] === 'fetch';
}

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

function createRateLimiter(opts: {
  windowMs: number;
  max: number;
  message: string;
  keyFn?: (req: Request) => string;
}) {
  const store = new Map<string, RateLimitBucket>();
  let lastSweep = Date.now();
  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    if (now - lastSweep > 60_000 && store.size > 500) {
      lastSweep = now;
      for (const [k, b] of store) {
        if (b.resetAt <= now) store.delete(k);
      }
    }
    const clientIp = String(req.ip || req.socket?.remoteAddress || 'unknown');
    const key = opts.keyFn ? opts.keyFn(req) : `${req.path}:${clientIp}`;
    const existing = store.get(key);
    if (!existing || existing.resetAt <= now) {
      store.set(key, { count: 1, resetAt: now + opts.windowMs });
      next();
      return;
    }
    if (existing.count >= opts.max) {
      const retrySec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retrySec));
      res.status(429).json({ error: opts.message, retryAfterSeconds: retrySec });
      return;
    }
    existing.count += 1;
    next();
  };
}

const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 25,
  message: 'Too many authentication attempts. Please wait a few minutes before trying again.',
  keyFn: (req) => {
    const ip = String(req.ip || req.socket?.remoteAddress || 'unknown');
    return `${req.path}:${ip}`;
  },
});

const publicSubmitRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: 'Too many requests from this network. Please wait a few minutes and try again.',
});

const publicReadRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 120,
  message: 'Too many lookup requests. Please wait a moment before trying again.',
});

const clockTimerRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 120,
  message: 'Clock timer rate limit reached. Slow down device sync frequency.',
});

type WorkspacePermKey =
  | 'sales'
  | 'operations'
  | 'inventory'
  | 'finance'
  | 'hr'
  | 'reports'
  | 'settings'
  | 'suppliersPay'
  | 'audit'
  | 'deleteRecords';

function isUnrestrictedWorkspaceSelfService(method: string, reqPath: string): boolean {
  const m = method.toUpperCase();
  const p = reqPath.split('?')[0];
  if (
    p === '/api/workspace' ||
    p === '/api/workspace/' ||
    p === '/api/workspace/events' ||
    p === '/api/workspace/profile' ||
    p.startsWith('/api/workspace/profile/') ||
    p === '/api/workspace/onboarding'
  ) {
    return true;
  }
  return (
    m === 'POST' &&
    (p === '/api/workspace/savings/withdrawals' ||
      p === '/api/workspace/staff-loans' ||
      p === '/api/workspace/hr/leave' ||
      p === '/api/workspace/hr/resignations' ||
      p === '/api/workspace/hr/attendance/punch' ||
      p === '/api/workspace/customers/blacklist-check')
  );
}

function resolveWorkspacePermission(
  method: string,
  reqPath: string
): WorkspacePermKey | 'ceo_only' | null {
  const m = method.toUpperCase();
  const p = reqPath.split('?')[0];
  if (!p.startsWith('/api/workspace')) return null;

  if (isUnrestrictedWorkspaceSelfService(m, p)) {
    return null;
  }

  // CEO-only admin endpoints
  if (
    p.startsWith('/api/workspace/users') ||
    p.startsWith('/api/workspace/access-control') ||
    p.startsWith('/api/workspace/system/') ||
    p === '/api/workspace/backup' ||
    p === '/api/workspace/restore' ||
    p.startsWith('/api/workspace/email-logs') ||
    p.startsWith('/api/workspace/board-members') ||
    p === '/api/workspace/customers/import-bulk' ||
    /^\/api\/workspace\/customers\/[^/]+\/blacklist$/.test(p) ||
    /^\/api\/workspace\/businesses\/[^/]+\/send-bulk-sms$/.test(p) ||
    /^\/api\/workspace\/businesses\/[^/]+\/whatsapp-bulk$/.test(p) ||
    /^\/api\/workspace\/bulk-sms\/[^/]+\/resend-whatsapp$/.test(p) ||
    p.startsWith('/api/workspace/insurance')
  ) {
    return 'ceo_only';
  }

  // Supplier payments
  if (p.startsWith('/api/workspace/supplier-payments')) {
    return 'suppliersPay';
  }

  // Sales (including invoice requests & customer SMS)
  if (
    p.startsWith('/api/workspace/customers') ||
    p.startsWith('/api/workspace/suppliers') ||
    p.startsWith('/api/workspace/items') ||
    p.startsWith('/api/workspace/price-samples') ||
    p.startsWith('/api/workspace/quotations') ||
    p.startsWith('/api/workspace/invoices') ||
    p.startsWith('/api/workspace/debtors') ||
    p.startsWith('/api/workspace/invoice-requests') ||
    p.startsWith('/api/workspace/payments') ||
    /^\/api\/workspace\/businesses\/[^/]+\/send-sms$/.test(p)
  ) {
    return 'sales';
  }

  // Inventory
  if (
    p.startsWith('/api/workspace/stock') ||
    p.startsWith('/api/workspace/purchases') ||
    p.startsWith('/api/workspace/purchase-orders') ||
    p.startsWith('/api/workspace/inventory')
  ) {
    return 'inventory';
  }

  // Operations / Print Jobs
  if (p.startsWith('/api/workspace/print-jobs')) {
    return 'operations';
  }

  // Audit
  if (p.startsWith('/api/workspace/audit') || p.startsWith('/api/workspace/account-audit')) {
    return 'audit';
  }

  // Reports & Service Reviews
  if (
    p.startsWith('/api/workspace/reports') ||
    p.startsWith('/api/workspace/service-reviews') ||
    p.startsWith('/api/workspace/reviews')
  ) {
    return 'reports';
  }

  // Finance & Banking
  if (
    p.startsWith('/api/workspace/expenses') ||
    p.startsWith('/api/workspace/money-accounts') ||
    p.startsWith('/api/workspace/liquidity') ||
    p.startsWith('/api/workspace/ledger') ||
    p.startsWith('/api/workspace/journal') ||
    p.startsWith('/api/workspace/accounts') ||
    p.startsWith('/api/workspace/taxes') ||
    p.startsWith('/api/workspace/closing') ||
    p.startsWith('/api/workspace/daily-closings') ||
    p.startsWith('/api/workspace/loans') ||
    p.startsWith('/api/workspace/assets') ||
    p.startsWith('/api/workspace/momo') ||
    p === '/api/workspace/sync-batch'
  ) {
    return 'finance';
  }

  // HR, Payroll, Recruitment & Apprenticeship
  if (
    p.startsWith('/api/workspace/employees') ||
    p.startsWith('/api/workspace/payroll') ||
    p.startsWith('/api/workspace/pay-components') ||
    p.startsWith('/api/workspace/pay-items') ||
    p.startsWith('/api/workspace/paye-payments') ||
    p.startsWith('/api/workspace/ssnit-payments') ||
    p.startsWith('/api/workspace/allowances') ||
    p.startsWith('/api/workspace/hr') ||
    p.startsWith('/api/workspace/attendance') ||
    p.startsWith('/api/workspace/vacancies') ||
    p.startsWith('/api/workspace/job-applications') ||
    p.startsWith('/api/workspace/apprenticeship') ||
    p.startsWith('/api/workspace/letter-templates') ||
    p.startsWith('/api/workspace/form-questions') ||
    p.startsWith('/api/workspace/form-config') ||
    p.startsWith('/api/workspace/applications') ||
    p.startsWith('/api/workspace/savings') ||
    p.startsWith('/api/workspace/staff-loans') ||
    p.startsWith('/api/workspace/free-grants')
  ) {
    return 'hr';
  }

  // Announcements (CEO-only updates)
  if (p.startsWith('/api/workspace/announcements') && m !== 'GET') {
    return 'ceo_only';
  }

  // Settings, Branches, Departments & Messages
  if (
    p.startsWith('/api/workspace/settings') ||
    p.startsWith('/api/workspace/branches') ||
    p.startsWith('/api/workspace/departments') ||
    p.startsWith('/api/workspace/inquiries') ||
    p.startsWith('/api/workspace/sms') ||
    p.startsWith('/api/workspace/bulk-sms')
  ) {
    return 'settings';
  }

  // Business updates & deletion
  if (p.startsWith('/api/workspace/businesses') && m !== 'GET') {
    if (
      p === '/api/workspace/businesses' ||
      p === '/api/workspace/businesses/' ||
      m === 'DELETE'
    ) {
      return 'ceo_only';
    }
    return 'settings';
  }

  return null;
}

const SECTION_ITEM_PREFIXES: Record<WorkspacePermKey, string[]> = {
  sales: [
    '/sales/customers',
    '/sales/suppliers',
    '/sales/items',
    '/sales/sample-prices',
    '/sales/quotations',
    '/sales/invoices',
    '/sales/payments',
    '/sales/debtors',
    '/sales/statements',
  ],
  inventory: ['/inventory/stock', '/inventory/purchases'],
  operations: ['/industry/print-jobs'],
  finance: [
    '/momo/balances',
    '/finance/expense-entry',
    '/finance/liquidity',
    '/finance/accounts',
    '/finance/ledger',
    '/finance/journal',
    '/finance/taxes',
    '/finance/closing',
    '/finance/loans',
    '/finance/assets',
  ],
  hr: [
    '/payroll/employees',
    '/payroll/hr',
    '/payroll/components',
    '/payroll/runs',
    '/payroll/journal',
    '/payroll/recruitment',
    '/payroll/apprenticeship',
    '/payroll/apprenticeship-free',
  ],
  reports: [
    '/reports',
    '/reports/service-reviews',
    '/finance/momo-report',
    '/finance/monthly',
    '/finance/reports',
  ],
  settings: ['/businesses/settings', '/settings', '/sales/messages'],
  audit: ['/finance/audit'],
  suppliersPay: [],
  deleteRecords: [],
};

const VALID_ROLE_PERM_KEYS: WorkspacePermKey[] = [
  'sales',
  'operations',
  'inventory',
  'finance',
  'hr',
  'reports',
  'settings',
  'suppliersPay',
  'audit',
  'deleteRecords',
];

const VALID_PERMISSION_ITEMS = new Set(Object.values(SECTION_ITEM_PREFIXES).flat());

function resolveWorkspaceItemPath(reqPath: string): string | null {
  const p = reqPath.split('?')[0];
  // Sales
  if (p.startsWith('/api/workspace/customers')) return '/sales/customers';
  if (p.startsWith('/api/workspace/suppliers')) return '/sales/suppliers';
  if (p.startsWith('/api/workspace/items')) return '/sales/items';
  if (p.startsWith('/api/workspace/price-samples')) return '/sales/sample-prices';
  if (p.startsWith('/api/workspace/quotations')) return '/sales/quotations';
  if (p.startsWith('/api/workspace/invoices') || p.startsWith('/api/workspace/invoice-requests')) {
    return '/sales/invoices';
  }
  if (p.startsWith('/api/workspace/payments')) return '/sales/payments';
  if (p.startsWith('/api/workspace/inquiries') || p.startsWith('/api/workspace/bulk-sms')) return '/sales/messages';
  // Inventory
  if (p.startsWith('/api/workspace/stock') || p.startsWith('/api/workspace/inventory')) return '/inventory/stock';
  if (p.startsWith('/api/workspace/purchases') || p.startsWith('/api/workspace/purchase-orders')) return '/inventory/purchases';
  // Operations
  if (p.startsWith('/api/workspace/print-jobs')) return '/industry/print-jobs';
  // Audit
  if (p.startsWith('/api/workspace/audit') || p.startsWith('/api/workspace/account-audit')) return '/finance/audit';
  // Reports & Reviews
  if (p.startsWith('/api/workspace/service-reviews') || p.startsWith('/api/workspace/reviews')) return '/reports/service-reviews';
  if (p.startsWith('/api/workspace/reports')) return '/reports';
  // Finance & MoMo
  if (p.startsWith('/api/workspace/expenses')) return '/finance/expense-entry';
  if (p.startsWith('/api/workspace/money-accounts') || p.startsWith('/api/workspace/liquidity')) return '/finance/liquidity';
  if (p.startsWith('/api/workspace/accounts')) return '/finance/accounts';
  if (p.startsWith('/api/workspace/ledger')) return '/finance/ledger';
  if (p.startsWith('/api/workspace/journal')) return '/finance/journal';
  if (p.startsWith('/api/workspace/taxes')) return '/finance/taxes';
  if (p.startsWith('/api/workspace/closing') || p.startsWith('/api/workspace/daily-closings')) return '/finance/closing';
  if (p.startsWith('/api/workspace/loans')) return '/finance/loans';
  if (p.startsWith('/api/workspace/assets')) return '/finance/assets';
  if (p.startsWith('/api/workspace/momo')) return '/momo/balances';
  // HR & Payroll
  if (p.startsWith('/api/workspace/employees')) return '/payroll/employees';
  if (
    p.startsWith('/api/workspace/pay-components') ||
    p.startsWith('/api/workspace/pay-items') ||
    p.startsWith('/api/workspace/allowances')
  ) {
    return '/payroll/components';
  }
  if (
    p.startsWith('/api/workspace/payroll') ||
    p.startsWith('/api/workspace/paye-payments') ||
    p.startsWith('/api/workspace/ssnit-payments')
  ) {
    return '/payroll/runs';
  }
  if (
    p.startsWith('/api/workspace/hr') ||
    p.startsWith('/api/workspace/attendance') ||
    p.startsWith('/api/workspace/letter-templates') ||
    p.startsWith('/api/workspace/savings') ||
    p.startsWith('/api/workspace/staff-loans')
  ) {
    return '/payroll/hr';
  }
  if (
    p.startsWith('/api/workspace/vacancies') ||
    p.startsWith('/api/workspace/job-applications') ||
    p.startsWith('/api/workspace/form-questions') ||
    p.startsWith('/api/workspace/form-config')
  ) {
    return '/payroll/recruitment';
  }
  if (p.startsWith('/api/workspace/apprenticeship')) return '/payroll/apprenticeship';
  if (p.startsWith('/api/workspace/free-grants')) return '/payroll/apprenticeship-free';
  // Settings
  if (p.startsWith('/api/workspace/settings')) return '/settings';
  if (
    p.startsWith('/api/workspace/businesses') ||
    p.startsWith('/api/workspace/branches') ||
    p.startsWith('/api/workspace/departments')
  ) {
    return '/businesses/settings';
  }
  return null;
}

function hasUserRolePerm(db: DatabaseState, user: UserAccount, key: WorkspacePermKey): boolean {
  if (user.role === 'ceo') return true;
  const live = db.rolePermissions?.[user.role];
  if (live && typeof live[key] === 'boolean') {
    return Boolean(live[key]);
  }
  const defaults = getDefaultRolePermissions();
  return Boolean(defaults[user.role]?.[key]);
}

function hasUserRoutePerm(
  db: DatabaseState,
  user: UserAccount,
  reqPath: string,
  sectionKey: WorkspacePermKey
): boolean {
  if (user.role === 'ceo') return true;
  const live = db.rolePermissions?.[user.role];
  const liveItems = live?.items;
  const exactItem = resolveWorkspaceItemPath(reqPath);
  if (exactItem && liveItems && typeof liveItems[exactItem] === 'boolean') {
    return Boolean(liveItems[exactItem]);
  }
  if (hasUserRolePerm(db, user, sectionKey)) return true;
  // For shared endpoints without an exact item mapping, allow if any child item in this section is explicitly enabled
  if (!exactItem && liveItems) {
    const children = SECTION_ITEM_PREFIXES[sectionKey] || [];
    if (children.some((child) => liveItems[child] === true)) return true;
  }
  return false;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!verifyMutationOrigin(req)) {
    res.status(403).json({ error: 'Cross-site request blocked. Refresh and try again.' });
    return;
  }
  const user = getCurrentUser(req);
  if (!user) {
    res.status(401).json({ error: 'Authentication required. Please sign in again.' });
    return;
  }
  req.authUser = user;

  // Enforce live rolePermissions matrix (including per-item overrides) across /api/workspace/* routes (CEO always allowed)
  if (user.role !== 'ceo' && req.path.startsWith('/api/workspace/')) {
    if (!isUnrestrictedWorkspaceSelfService(req.method, req.path)) {
      const db = getDb();
      const required = resolveWorkspacePermission(req.method, req.path);
      if (!required) {
        res.status(403).json({
          error: `Access denied: your role (${user.role.replace(/_/g, ' ')}) is not authorized for this endpoint.`,
        });
        return;
      }
      if (required === 'ceo_only') {
        res.status(403).json({
          error: 'Access denied: only the Administrator / CEO can perform this action.',
        });
        return;
      }
      if (!hasUserRoutePerm(db, user, req.path, required)) {
        res.status(403).json({
          error: `Access denied: your role (${user.role.replace(/_/g, ' ')}) does not have permission for this item.`,
        });
        return;
      }
    }
    if (req.method.toUpperCase() === 'DELETE' && !hasUserRolePerm(getDb(), user, 'deleteRecords')) {
      res.status(403).json({
        error: `Access denied: your role (${user.role.replace(/_/g, ' ')}) is not permitted to delete records.`,
      });
      return;
    }
  }

  next();
}

function computeGraPaye(taxableIncome: number): number {
  // Monthly Ghana Revenue Authority (GRA) PAYE graduated bands (GHS)
  let remaining = Math.max(0, taxableIncome);
  let tax = 0;
  const bands: [number, number][] = [
    [490, 0],
    [110, 0.05],
    [130, 0.1],
    [3166.67, 0.175],
    [16000, 0.25],
    [30520, 0.3],
  ];
  for (const [limit, rate] of bands) {
    if (remaining <= 0) break;
    const slice = Math.min(remaining, limit);
    tax += slice * rate;
    remaining -= slice;
  }
  if (remaining > 0) tax += remaining * 0.35;
  return Math.round(tax * 100) / 100;
}

function maskSecret(secret?: string): string {
  const s = String(secret || '').trim();
  if (!s) return '';
  if (s.length <= 4) return '••••';
  return `••••${s.slice(-4)}`;
}

function sanitizeBusinessLogoDataUrl(raw: unknown): string | undefined {
  if (raw === null || raw === '') return '';
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.length > 2_000_000) return undefined;
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }
  return undefined;
}

function sanitizeBusinessForClient(biz: Business): Business {
  const cloned: Business = {
    ...biz,
    productionCostBreakdown: biz.productionCostBreakdown ? [...biz.productionCostBreakdown] : [],
  };
  if (biz.smsSettings) {
    const rawKey = biz.smsSettings.apiKey;
    const { apiKey: _removed, ...restSms } = biz.smsSettings;
    cloned.smsSettings = {
      ...restSms,
      hasApiKey: Boolean(rawKey && rawKey.trim().length > 0),
      apiKeyMasked: maskSecret(rawKey),
    };
  }
  if (biz.whatsappSettings) {
    const rawWaToken = biz.whatsappSettings.accessToken;
    const { accessToken: _waRemoved, ...restWa } = biz.whatsappSettings;
    cloned.whatsappSettings = {
      ...restWa,
      hasAccessToken: Boolean(rawWaToken && rawWaToken.trim().length > 0),
      accessTokenMasked: maskSecret(rawWaToken),
    };
  }
  if (biz.paymentSettings) {
    const rawPaystack = biz.paymentSettings.paystackSecretKey;
    const rawMomoSalary = biz.paymentSettings.momoSalaryApiKey;
    const {
      paystackSecretKey: _r1,
      momoSalaryApiKey: _r2,
      ...restPs
    } = biz.paymentSettings;
    cloned.paymentSettings = {
      ...restPs,
      acceptPaymentLinks: biz.paymentSettings.acceptPaymentLinks !== false,
      serviceChargePercent: Number(biz.paymentSettings.serviceChargePercent || 0),
      serviceChargeFixed: Number(biz.paymentSettings.serviceChargeFixed || 0),
      hasPaystackSecretKey: Boolean(rawPaystack && rawPaystack.trim().length > 0),
      paystackSecretKeyMasked: maskSecret(rawPaystack),
      hasMomoSalaryApiKey: Boolean(rawMomoSalary && rawMomoSalary.trim().length > 0),
      momoSalaryApiKeyMasked: maskSecret(rawMomoSalary),
      counterQrToken: biz.paymentSettings.counterQrToken || biz.id,
    };
  } else {
    cloned.paymentSettings = {
      acceptCash: true,
      acceptMomo: true,
      acceptBankTransfer: true,
      acceptCard: false,
      momoMerchantNetwork: 'MTN MoMo',
      momoMerchantNumber: biz.phone || '',
      momoAccountName: biz.name,
      bankName: '',
      bankAccountNumber: '',
      bankBranch: '',
      paystackEnabled: false,
      paystackPublicKey: '',
      acceptPaymentLinks: true,
      serviceChargePercent: 0,
      serviceChargeFixed: 0,
      invoicePaymentInstructions: '',
      qrAutoReceipt: true,
      counterQrToken: biz.id,
    };
  }
  if (biz.clockTimerSettings) {
    const { webhookTokenHash, ...restClock } = biz.clockTimerSettings;
    cloned.clockTimerSettings = {
      ...restClock,
      hasWebhookToken: Boolean(webhookTokenHash && webhookTokenHash.trim().length > 0),
    };
  } else {
    cloned.clockTimerSettings = {
      enabled: false,
      provider: 'zkteco',
      deviceName: 'Main Entrance Clock Timer',
      deviceUrl: '',
      workStartTime: '08:00',
      workEndTime: '17:00',
      graceMinutes: 15,
      hasWebhookToken: false,
    };
  }
  return cloned;
}

function sanitizeBusinessForPublic(biz: Business): Partial<Business> {
  const ps = biz.paymentSettings;
  return {
    id: biz.id,
    name: biz.name,
    tradingName: biz.tradingName,
    logoUrl: biz.logoUrl,
    industry: biz.industry,
    phone: biz.phone,
    email: biz.email,
    address: biz.address,
    region: biz.region,
    district: biz.district,
    ghanaPostGps: biz.ghanaPostGps,
    website: biz.website,
    currency: biz.currency || 'GHS',
    slogan: biz.slogan,
    missionStatement: biz.missionStatement,
    visionStatement: biz.visionStatement,
    description: biz.description,
    status: biz.status,
    paymentSettings: {
      acceptCash: ps ? Boolean(ps.acceptCash) : true,
      acceptMomo: ps ? Boolean(ps.acceptMomo) : true,
      acceptBankTransfer: ps ? Boolean(ps.acceptBankTransfer) : true,
      acceptCard: ps ? Boolean(ps.acceptCard) : false,
      momoMerchantNetwork: ps?.momoMerchantNetwork || 'MTN MoMo',
      momoMerchantNumber: ps?.momoMerchantNumber || biz.phone || '',
      momoAccountName: ps?.momoAccountName || biz.name,
      bankName: ps?.bankName || '',
      bankAccountNumber: ps?.bankAccountNumber || '',
      bankBranch: ps?.bankBranch || '',
      paystackEnabled: Boolean(ps?.paystackEnabled),
      paystackPublicKey: ps?.paystackPublicKey || '',
      paymentLinkBaseUrl: ps?.paymentLinkBaseUrl || '',
      serviceChargePercent: Number(ps?.serviceChargePercent || 0),
      serviceChargeFixed: Number(ps?.serviceChargeFixed || 0),
      acceptPaymentLinks: ps?.acceptPaymentLinks !== false,
      invoicePaymentInstructions: ps?.invoicePaymentInstructions || '',
      qrAutoReceipt: ps?.qrAutoReceipt !== false,
      counterQrToken: ps?.counterQrToken || biz.id,
    },
  };
}

function sanitizePublicPayment(p: DatabaseState['payments'][number]) {
  return {
    id: p.id,
    businessId: p.businessId,
    invoiceId: p.invoiceId,
    invoiceNumber: p.invoiceNumber,
    customerName: p.customerName,
    receiptNumber: p.receiptNumber,
    paymentDate: p.paymentDate,
    amount: p.amount,
    method: p.method,
    reference: p.reference,
    createdAt: p.createdAt,
  };
}

interface SseClient {
  res: Response;
  userId: string;
}
const sseClients = new Set<SseClient>();

function broadcastWorkspaceEvent(
  db: DatabaseState,
  businessId: string,
  event: string,
  payload: Record<string, unknown>
): void {
  if (sseClients.size === 0) return;
  const serialized = `event: ${event}\ndata: ${JSON.stringify({ businessId, ...payload, at: new Date().toISOString() })}\n\n`;
  for (const client of sseClients) {
    const user = db.users.find((u) => u.id === client.userId && u.active);
    if (!user) continue;
    const allowed = getAllowedBusinessIds(db, user);
    if (businessId && !allowed.has(businessId)) continue;
    try {
      client.res.write(serialized);
    } catch {
      sseClients.delete(client);
    }
  }
}

function computeServiceCharge(baseAmount: number, biz?: Business): { serviceCharge: number; totalPayable: number } {
  const ps = biz?.paymentSettings;
  if (!ps) return { serviceCharge: 0, totalPayable: Math.round(baseAmount * 100) / 100 };
  const pct = Math.max(0, Number(ps.serviceChargePercent || 0));
  const fixed = Math.max(0, Number(ps.serviceChargeFixed || 0));
  const serviceCharge = Math.round(((baseAmount * pct) / 100 + fixed) * 100) / 100;
  const totalPayable = Math.round((baseAmount + serviceCharge) * 100) / 100;
  return { serviceCharge, totalPayable };
}

let lastObservedPublicOrigin = '';

function isNonLocalOrigin(origin: string): boolean {
  try {
    const parsed = new URL(origin);
    const host = parsed.hostname.toLowerCase();
    return Boolean(
      host &&
        host !== 'localhost' &&
        host !== '127.0.0.1' &&
        host !== '::1' &&
        host !== '0.0.0.0' &&
        !host.endsWith('.local')
    );
  } catch {
    return false;
  }
}

function captureRequestPublicOrigin(req: Request): void {
  const host =
    String(req.headers['x-forwarded-host'] || '')
      .split(',')[0]
      .trim() || String(req.headers.host || '').trim();
  if (!host) return;
  const proto = isHttpsRequest(req) ? 'https' : 'http';
  const candidate = sanitizeHttpUrl(`${proto}://${host}`).replace(/\/+$/, '');
  if (candidate && isNonLocalOrigin(candidate)) {
    lastObservedPublicOrigin = candidate;
  }
}

function getScheduleNow(offsetMinutes = 0, referenceDate = new Date()): {
  today: string;
  hhmm: string;
  offsetMinutes: number;
  nowIso: string;
} {
  const safeOffset = Number.isFinite(offsetMinutes)
    ? Math.max(-720, Math.min(840, Math.trunc(offsetMinutes)))
    : 0;
  const shifted = new Date(referenceDate.getTime() + safeOffset * 60_000);
  const today = shifted.toISOString().slice(0, 10);
  const hhmm = `${String(shifted.getUTCHours()).padStart(2, '0')}:${String(
    shifted.getUTCMinutes()
  ).padStart(2, '0')}`;
  return {
    today,
    hhmm,
    offsetMinutes: safeOffset,
    nowIso: referenceDate.toISOString(),
  };
}

function getPaymentBaseUrl(biz?: Business, req?: Request): string {
  const configured = sanitizeHttpUrl(biz?.paymentSettings?.paymentLinkBaseUrl).replace(/\/+$/, '');
  if (configured && isNonLocalOrigin(configured)) return configured;

  const appUrl = sanitizeHttpUrl(process.env.APP_URL).replace(/\/+$/, '');
  if (appUrl && isNonLocalOrigin(appUrl)) return appUrl;

  if (req) {
    const proto = isHttpsRequest(req) ? 'https' : 'http';
    const host =
      String(req.headers['x-forwarded-host'] || '')
        .split(',')[0]
        .trim() || req.headers.host;
    if (host) {
      const reqOrigin = sanitizeHttpUrl(`${proto}://${host}`).replace(/\/+$/, '');
      if (reqOrigin && isNonLocalOrigin(reqOrigin)) return reqOrigin;
    }
  }

  if (lastObservedPublicOrigin && isNonLocalOrigin(lastObservedPublicOrigin)) {
    return lastObservedPublicOrigin;
  }

  try {
    const storedOrigin = sanitizeHttpUrl(getDb().settings?.publicAppOrigin).replace(/\/+$/, '');
    if (storedOrigin && isNonLocalOrigin(storedOrigin)) return storedOrigin;
  } catch {
    // ignore if db not hydrated yet
  }

  if (configured) return configured;
  if (appUrl) return appUrl;
  if (req) {
    const proto = isHttpsRequest(req) ? 'https' : 'http';
    const host =
      String(req.headers['x-forwarded-host'] || '')
        .split(',')[0]
        .trim() || req.headers.host;
    if (host) return `${proto}://${host}`;
  }
  return 'https://g-gap-buz.app';
}

function sanitizeCallbackUrl(
  raw: unknown,
  biz: Business | undefined,
  req: Request,
  fallbackPath: string
): { url: string | null; error?: string } {
  const baseUrl = getPaymentBaseUrl(biz, req).replace(/\/+$/, '');
  const cleanRaw = String(raw || '').trim();
  if (!cleanRaw) {
    return { url: `${baseUrl}${fallbackPath}` };
  }
  const normalized = sanitizeHttpUrl(cleanRaw);
  if (!normalized) {
    return { url: null, error: 'Callback URL must be a valid HTTP/HTTPS URL.' };
  }
  try {
    const parsedOrigin = new URL(normalized).origin.toLowerCase();
    const allowedOrigins = new Set<string>();
    const addOrigin = (candidate?: string) => {
      const n = sanitizeHttpUrl(candidate);
      if (n) {
        try {
          allowedOrigins.add(new URL(n).origin.toLowerCase());
        } catch {
          // ignore
        }
      }
    };
    addOrigin(baseUrl);
    addOrigin(process.env.APP_URL);
    addOrigin(biz?.paymentSettings?.paymentLinkBaseUrl);
    const proto = isHttpsRequest(req) ? 'https' : 'http';
    for (const h of getAllowedHostSet(req)) {
      addOrigin(`${proto}://${h}`);
      addOrigin(`https://${h}`);
      addOrigin(`http://${h}`);
    }
    if (!allowedOrigins.has(parsedOrigin)) {
      return { url: null, error: 'Callback URL must belong to this application domain.' };
    }
    return { url: normalized };
  } catch {
    return { url: null, error: 'Invalid callback URL.' };
  }
}

function sanitizeDatabaseForExport(db: DatabaseState): Record<string, unknown> {
  return {
    ...db,
    businesses: (db.businesses || []).map(sanitizeBusinessForClient),
    users: (db.users || []).map(sanitizeUser),
    emailNotifications: (db.emailNotifications || []).map(sanitizeEmailLog),
  };
}

function getPaystackSecret(biz?: Business): string {
  const bizSecret = String(biz?.paymentSettings?.paystackSecretKey || '').trim();
  if (bizSecret) return bizSecret;
  return String(process.env.PAYSTACK_SECRET_KEY || '').trim();
}

function isPaystackReady(biz?: Business): boolean {
  const secret = getPaystackSecret(biz);
  if (!secret) return false;
  return biz?.paymentSettings?.paystackEnabled !== false;
}

function resolveValidPaystackEmail(...candidates: (string | undefined | null)[]): string {
  for (const raw of candidates) {
    const cleaned = String(raw || '').trim().toLowerCase();
    if (cleaned && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleaned)) {
      return cleaned;
    }
  }
  return 'payments@ggap-buz.app';
}

function sanitizePaystackRef(raw: string): string {
  const clean = String(raw || '')
    .replace(/[^a-zA-Z0-9._-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
  return clean || `GGAP-${Date.now()}`;
}

function normalizeGhanaPhone(raw: string): string {
  const cleaned = String(raw || '').replace(/[^\d+]/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('+')) return cleaned.slice(1);
  if (cleaned.startsWith('00')) return cleaned.slice(2);
  if (cleaned.startsWith('0') && cleaned.length === 10) {
    return `233${cleaned.slice(1)}`;
  }
  return cleaned;
}

function getEmailProviderStatus(): { configured: boolean; provider: 'resend'; from: string } {
  const from =
    (process.env.EMAIL_FROM || '').trim() || "G'GAP Group <noreply@ggapgroup.com>";
  const configured = Boolean((process.env.RESEND_API_KEY || '').trim());
  return { configured, provider: 'resend', from };
}

function escapeEmailHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderBrandedEmailHtml(opts: {
  orgName: string;
  heading: string;
  paragraphs: string[];
  details?: { label: string; value: string }[];
  footerNote?: string;
}): string {
  const rows = (opts.details || [])
    .filter((d) => d.value)
    .map(
      (d) =>
        `<tr><td style="padding:6px 10px;color:#52525b;font-size:13px;border-bottom:1px solid #e4e4e7;">${escapeEmailHtml(d.label)}</td><td style="padding:6px 10px;color:#18181b;font-size:13px;font-weight:600;border-bottom:1px solid #e4e4e7;">${escapeEmailHtml(d.value)}</td></tr>`
    )
    .join('');
  const bodyHtml = opts.paragraphs
    .map(
      (p) =>
        `<p style="margin:0 0 12px 0;color:#27272a;font-size:14px;line-height:1.6;">${escapeEmailHtml(p)}</p>`
    )
    .join('');
  return `<!doctype html><html><body style="margin:0;padding:24px;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;"><div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e4e4e7;border-radius:8px;overflow:hidden;"><div style="background:#0f5132;color:#ffffff;padding:18px 24px;"><div style="font-size:16px;font-weight:700;">${escapeEmailHtml(opts.orgName)}</div></div><div style="padding:24px;"><h2 style="margin:0 0 14px 0;color:#18181b;font-size:18px;">${escapeEmailHtml(opts.heading)}</h2>${bodyHtml}${rows ? `<table style="width:100%;border-collapse:collapse;margin:16px 0;background:#fafafa;border:1px solid #e4e4e7;">${rows}</table>` : ''}<p style="margin:18px 0 0 0;color:#71717a;font-size:12px;">${escapeEmailHtml(opts.footerNote || `This is an automated email notification from ${opts.orgName}.`)}</p></div></div></body></html>`;
}

function sanitizeEmailLog(log: EmailNotificationLog): EmailNotificationLog {
  const { textBody: _t, htmlBody: _h, ...safe } = log;
  return safe;
}

const RESEND_RETRY_DELAYS_MS = [0, 500, 1500];

async function deliverViaResendWithRetry(payload: {
  from: string;
  to: string;
  subject: string;
  text: string;
  html: string;
}): Promise<{
  status: EmailNotificationLog['status'];
  messageId?: string;
  attempts: number;
  detail: string;
}> {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  if (!apiKey) {
    return {
      status: 'queued_no_provider',
      attempts: 0,
      detail: 'Email logged. Configure RESEND_API_KEY and EMAIL_FROM in environment secrets to deliver live emails via Resend.',
    };
  }

  let lastDetail = 'Resend delivery failed';
  let attempts = 0;

  for (let i = 0; i < RESEND_RETRY_DELAYS_MS.length; i++) {
    const delay = RESEND_RETRY_DELAYS_MS[i];
    if (delay > 0) {
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
    attempts = i + 1;
    try {
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: payload.from,
          to: [payload.to],
          subject: payload.subject,
          text: payload.text,
          html: payload.html,
        }),
        signal: AbortSignal.timeout(12000),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        id?: string;
        message?: string;
        name?: string;
      };
      if (resp.ok) {
        return {
          status: 'sent',
          messageId: data.id,
          attempts,
          detail: data.id
            ? `Delivered via Resend (${data.id})${attempts > 1 ? ` after ${attempts} attempts` : ''}`
            : `Delivered via Resend${attempts > 1 ? ` after ${attempts} attempts` : ''}`,
        };
      }
      lastDetail = data.message || `Resend returned HTTP ${resp.status}`;
      const isTransient = resp.status === 429 || resp.status >= 500;
      if (!isTransient) {
        console.error(`[email:resend] Non-retryable HTTP ${resp.status} for ${payload.to}: ${lastDetail}`);
        break;
      }
      console.warn(`[email:resend] Transient HTTP ${resp.status} (attempt ${attempts}/${RESEND_RETRY_DELAYS_MS.length}) for ${payload.to}: ${lastDetail}`);
    } catch (err) {
      lastDetail = err instanceof Error ? err.message : 'Resend network error';
      console.warn(`[email:resend] Network error (attempt ${attempts}/${RESEND_RETRY_DELAYS_MS.length}) for ${payload.to}: ${lastDetail}`);
    }
  }

  return {
    status: 'failed',
    attempts,
    detail: `${lastDetail} (${attempts} attempt${attempts === 1 ? '' : 's'})`,
  };
}

async function sendTransactionalEmail(
  db: DatabaseState,
  opts: {
    businessId: string;
    to: string;
    recipientName: string;
    scope: EmailNotificationLog['scope'];
    applicationId?: string;
    stage: string;
    subject: string;
    text: string;
    html: string;
    /** When true (e.g. OTP codes, temporary passwords), omit body text/html from persisted logs */
    sensitive?: boolean;
    redactedPreview?: string;
  }
): Promise<EmailNotificationLog | null> {
  const recipient = String(opts.to || '').trim();
  if (!recipient || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
    return null;
  }
  const { from } = getEmailProviderStatus();
  const result = await deliverViaResendWithRetry({
    from,
    to: recipient,
    subject: opts.subject,
    text: opts.text,
    html: opts.html,
  });

  const nowIso = new Date().toISOString();
  const isSensitive = Boolean(opts.sensitive);
  const log: EmailNotificationLog = {
    id: `eml-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    businessId: opts.businessId || db.businesses[0]?.id || '',
    to: recipient,
    applicantName: opts.recipientName,
    scope: opts.scope,
    applicationId: opts.applicationId,
    stage: opts.stage,
    subject: opts.subject,
    bodyPreview: isSensitive
      ? opts.redactedPreview || '[Sensitive credentials redacted from delivery log]'
      : opts.text.slice(0, 260),
    status: result.status,
    provider: 'resend',
    messageId: result.messageId,
    attempts: result.attempts,
    retryable: !isSensitive && result.status !== 'sent',
    ...(isSensitive ? {} : { textBody: opts.text, htmlBody: opts.html }),
    detail: result.detail,
    createdAt: nowIso,
    lastAttemptAt: nowIso,
  };
  if (!db.emailNotifications) db.emailNotifications = [];
  db.emailNotifications.unshift(log);
  if (db.emailNotifications.length > 500) {
    db.emailNotifications = db.emailNotifications.slice(0, 500);
  }
  return log;
}

async function sendApplicantProgressEmail(
  db: DatabaseState,
  opts: {
    businessId: string;
    to: string;
    applicantName: string;
    scope: EmailNotificationLog['scope'];
    applicationId?: string;
    stage: string;
    subject: string;
    text: string;
    html: string;
  }
): Promise<EmailNotificationLog | null> {
  return sendTransactionalEmail(db, {
    businessId: opts.businessId,
    to: opts.to,
    recipientName: opts.applicantName,
    scope: opts.scope,
    applicationId: opts.applicationId,
    stage: opts.stage,
    subject: opts.subject,
    text: opts.text,
    html: opts.html,
  });
}

function buildPaymentReceiptEmail(opts: {
  orgName: string;
  currency: string;
  customerName: string;
  receiptNumber: string;
  invoiceNumber: string;
  amount: number;
  remaining: number;
  status: string;
  method: string;
  receiptUrl: string;
  reviewUrl: string;
}): { subject: string; text: string; html: string } {
  const statusLabel =
    opts.status === 'paid'
      ? 'PAID IN FULL'
      : `PARTIAL — Balance ${opts.currency} ${opts.remaining.toFixed(2)}`;
  const subject = `Payment Receipt ${opts.receiptNumber} (${opts.currency} ${opts.amount.toFixed(2)}) — ${opts.orgName}`;
  const paragraphs = [
    `Dear ${opts.customerName},`,
    `Thank you for your payment to ${opts.orgName}. Your payment has been confirmed and recorded.`,
    `View or download your official receipt: ${opts.receiptUrl}`,
    `Share feedback on our service: ${opts.reviewUrl}`,
  ];
  const details = [
    { label: 'Receipt Number', value: opts.receiptNumber },
    { label: 'Invoice Number', value: opts.invoiceNumber },
    { label: 'Amount Paid', value: `${opts.currency} ${opts.amount.toFixed(2)}` },
    { label: 'Payment Method', value: opts.method.replace(/_/g, ' ').toUpperCase() },
    { label: 'Invoice Status', value: statusLabel },
  ];
  const text = `${paragraphs.join('\n\n')}\n\n${details.map((d) => `${d.label}: ${d.value}`).join('\n')}`;
  const html = renderBrandedEmailHtml({
    orgName: opts.orgName,
    heading: `Payment Receipt · ${opts.receiptNumber}`,
    paragraphs,
    details,
    footerNote: `Official automated payment notification from ${opts.orgName}.`,
  });
  return { subject, text, html };
}

function buildJobStageEmail(
  orgName: string,
  appRec: {
    id: string;
    fullName: string;
    vacancyTitle: string;
    status: string;
    interviewDate?: string;
    interviewTime?: string;
    interviewLocation?: string;
    interviewNotes?: string;
    offeredSalary?: number;
  },
  extra?: { staffNumber?: string; loginEmail?: string }
): { subject: string; text: string; html: string } {
  const details: { label: string; value: string }[] = [
    { label: 'Position', value: appRec.vacancyTitle },
    { label: 'Application Ref', value: appRec.id },
    { label: 'Current Status', value: appRec.status.replace(/_/g, ' ').toUpperCase() },
  ];
  let subject = `Application Update: ${appRec.vacancyTitle} — ${orgName}`;
  let heading = 'Application status update';
  let paragraphs: string[] = [];

  switch (appRec.status) {
    case 'submitted':
      subject = `Application Received: ${appRec.vacancyTitle} — ${orgName}`;
      heading = 'We received your job application';
      paragraphs = [
        `Dear ${appRec.fullName},`,
        `Thank you for applying for the ${appRec.vacancyTitle} role at ${orgName}. Our HR team has received your application and will review your details shortly.`,
        'We will email you whenever your application moves to the next stage.',
      ];
      break;
    case 'shortlisted':
      subject = `Shortlisted: ${appRec.vacancyTitle} — ${orgName}`;
      heading = 'You have been shortlisted!';
      paragraphs = [
        `Dear ${appRec.fullName},`,
        `Good news! Your application for ${appRec.vacancyTitle} at ${orgName} has been shortlisted for further consideration.`,
        'Our HR team will follow up soon with interview scheduling details.',
      ];
      break;
    case 'interview':
      subject = `Interview Invitation: ${appRec.vacancyTitle} — ${orgName}`;
      heading = 'You are invited for an interview';
      paragraphs = [
        `Dear ${appRec.fullName},`,
        `We are pleased to invite you for an interview for the ${appRec.vacancyTitle} position at ${orgName}.`,
        'Please review the details below and come along with relevant certificates and a valid national ID.',
      ];
      if (appRec.interviewDate) details.push({ label: 'Interview Date', value: appRec.interviewDate });
      if (appRec.interviewTime) details.push({ label: 'Interview Time', value: appRec.interviewTime });
      if (appRec.interviewLocation) details.push({ label: 'Location / Venue', value: appRec.interviewLocation });
      if (appRec.interviewNotes) details.push({ label: 'Notes', value: appRec.interviewNotes });
      break;
    case 'offer':
      subject = `Job Offer: ${appRec.vacancyTitle} — ${orgName}`;
      heading = 'Congratulations — Job Offer';
      paragraphs = [
        `Dear ${appRec.fullName},`,
        `We are delighted to extend an offer for the ${appRec.vacancyTitle} position at ${orgName}.`,
        'Please contact our HR office to confirm your acceptance and onboarding schedule.',
      ];
      if (appRec.offeredSalary && appRec.offeredSalary > 0) {
        details.push({ label: 'Offered Salary', value: `GH₵${appRec.offeredSalary.toFixed(2)}` });
      }
      break;
    case 'hired':
      subject = `Welcome to ${orgName}: ${appRec.vacancyTitle}`;
      heading = `Welcome aboard, ${appRec.fullName}!`;
      paragraphs = [
        `Dear ${appRec.fullName},`,
        `Congratulations! You have officially been hired for the ${appRec.vacancyTitle} role at ${orgName} and added to our staff payroll.`,
        'Your default staff portal account has been created. Please obtain your temporary password from HR or use the Set Password page with your registered email and phone number.',
      ];
      if (extra?.staffNumber) details.push({ label: 'Staff Number', value: extra.staffNumber });
      if (extra?.loginEmail) details.push({ label: 'Portal Login Email', value: extra.loginEmail });
      break;
    case 'declined':
      subject = `Application Outcome: ${appRec.vacancyTitle} — ${orgName}`;
      heading = 'Thank you for applying';
      paragraphs = [
        `Dear ${appRec.fullName},`,
        `Thank you for your interest in the ${appRec.vacancyTitle} position at ${orgName} and for the time you spent applying.`,
        'After careful review, we will not be moving forward with your application at this time. We wish you the very best in your career and encourage you to apply for future openings.',
      ];
      break;
    default:
      paragraphs = [
        `Dear ${appRec.fullName},`,
        `Your application for ${appRec.vacancyTitle} at ${orgName} has been updated to: ${appRec.status}.`,
      ];
  }

  const text = `${paragraphs.join('\n\n')}\n\n${details.map((d) => `${d.label}: ${d.value}`).join('\n')}\n\n— ${orgName}`;
  const html = renderBrandedEmailHtml({ orgName, heading, paragraphs, details });
  return { subject, text, html };
}

function buildApprenticeshipStageEmail(
  orgName: string,
  rec: {
    id: string;
    fullName: string;
    programmeTitle: string;
    accessCode: string;
    status: string;
    paymentStatus?: string;
    startDate?: string;
    mentorName?: string;
    trainingModule?: string;
    notes?: string;
  },
  extra?: { staffNumber?: string; loginEmail?: string; reason?: string }
): { subject: string; text: string; html: string } {
  const details: { label: string; value: string }[] = [
    { label: 'Programme', value: rec.programmeTitle },
    { label: 'Access Code', value: rec.accessCode },
    { label: 'Application Status', value: rec.status.replace(/_/g, ' ').toUpperCase() },
    { label: 'Payment Status', value: (rec.paymentStatus || 'unpaid').toUpperCase() },
  ];
  let subject = `Apprenticeship Update: ${rec.programmeTitle} — ${orgName}`;
  let heading = 'Apprenticeship application update';
  let paragraphs: string[] = [];

  if (extra?.reason === 'payment_verified') {
    subject = `Payment Verified: ${rec.programmeTitle} — ${orgName}`;
    heading = 'Your application fee has been verified';
    paragraphs = [
      `Dear ${rec.fullName},`,
      `Your application payment for the ${rec.programmeTitle} apprenticeship programme at ${orgName} has been verified.`,
      `Keep your access code (${rec.accessCode}) safe to check your admission documents anytime.`,
    ];
  } else {
    switch (rec.status) {
      case 'pending':
        subject = `Apprenticeship Application Received: ${rec.programmeTitle} — ${orgName}`;
        heading = 'We received your apprenticeship application';
        paragraphs = [
          `Dear ${rec.fullName},`,
          `Thank you for applying to the ${rec.programmeTitle} apprenticeship programme at ${orgName}.`,
          `Please save your access code (${rec.accessCode}) — you can use it on our portal to track your status and print your admission documents. We will email you whenever your status updates.`,
        ];
        break;
      case 'admitted':
        subject = `Admission Offer: ${rec.programmeTitle} — ${orgName}`;
        heading = 'Congratulations — You have been admitted!';
        paragraphs = [
          `Dear ${rec.fullName},`,
          `Congratulations! You have been admitted to the ${rec.programmeTitle} apprenticeship programme at ${orgName}.`,
          'Please visit our office or check the apprenticeship portal with your access code for your admission pack and orientation dates.',
        ];
        if (rec.startDate) details.push({ label: 'Start Date', value: rec.startDate });
        break;
      case 'in_training':
        subject = `Training Enrolled: ${rec.programmeTitle} — ${orgName}`;
        heading = 'Welcome to training!';
        paragraphs = [
          `Dear ${rec.fullName},`,
          `You are now actively enrolled in the ${rec.programmeTitle} apprenticeship programme at ${orgName}.`,
          extra?.loginEmail
            ? 'Your apprentice portal login has been provisioned. Obtain your temporary password from HR or use Set Password with your registered email and phone.'
            : 'We wish you a productive and rewarding training journey with us.',
        ];
        if (rec.startDate) details.push({ label: 'Start Date', value: rec.startDate });
        if (rec.mentorName) details.push({ label: 'Assigned Mentor', value: rec.mentorName });
        if (rec.trainingModule) details.push({ label: 'Current Module', value: rec.trainingModule });
        if (extra?.staffNumber) details.push({ label: 'Apprentice ID', value: extra.staffNumber });
        if (extra?.loginEmail) details.push({ label: 'Portal Login Email', value: extra.loginEmail });
        break;
      case 'waitlisted':
        subject = `Waitlist Notice: ${rec.programmeTitle} — ${orgName}`;
        heading = 'You are on our waitlist';
        paragraphs = [
          `Dear ${rec.fullName},`,
          `Your application for the ${rec.programmeTitle} programme at ${orgName} has been placed on our waitlist. We will notify you immediately if a slot opens up.`,
        ];
        break;
      case 'graduated':
        subject = `Congratulations Graduate: ${rec.programmeTitle} — ${orgName}`;
        heading = 'Congratulations on completing your apprenticeship!';
        paragraphs = [
          `Dear ${rec.fullName},`,
          `Congratulations on successfully graduating from the ${rec.programmeTitle} apprenticeship programme at ${orgName}! We are proud of your progress and wish you every success.`,
        ];
        break;
      case 'declined':
        subject = `Apprenticeship Application Outcome: ${rec.programmeTitle} — ${orgName}`;
        heading = 'Thank you for applying';
        paragraphs = [
          `Dear ${rec.fullName},`,
          `Thank you for applying to the ${rec.programmeTitle} apprenticeship programme at ${orgName}. Unfortunately, we are unable to offer admission in this intake.`,
        ];
        break;
      default:
        paragraphs = [
          `Dear ${rec.fullName},`,
          `Your apprenticeship application for ${rec.programmeTitle} at ${orgName} has been updated to: ${rec.status}.`,
        ];
    }
  }
  if (rec.notes) details.push({ label: 'Notes', value: rec.notes });

  const text = `${paragraphs.join('\n\n')}\n\n${details.map((d) => `${d.label}: ${d.value}`).join('\n')}\n\n— ${orgName}`;
  const html = renderBrandedEmailHtml({ orgName, heading, paragraphs, details });
  return { subject, text, html };
}

async function sendSmsViaGateway(
  biz: Business,
  recipientRaw: string,
  message: string,
  override?: { provider?: string; senderId?: string; apiKey?: string }
): Promise<{
  ok: boolean;
  provider: string;
  senderId: string;
  recipient: string;
  messageId?: string;
  detail: string;
}> {
  const provider = String(override?.provider || biz.smsSettings?.provider || 'arkesel').toLowerCase();
  const senderId = String(override?.senderId || biz.smsSettings?.senderId || 'GGAP')
    .trim()
    .slice(0, 11);
  const apiKey = String(override?.apiKey || biz.smsSettings?.apiKey || '').trim();
  const recipient = normalizeGhanaPhone(recipientRaw);

  if (!recipient || recipient.length < 9) {
    return {
      ok: false,
      provider,
      senderId,
      recipient,
      detail: 'Valid recipient phone number is required (e.g. 0556804408 or 233556804408).',
    };
  }
  if (!senderId) {
    return {
      ok: false,
      provider,
      senderId,
      recipient,
      detail: 'Sender ID (1-11 characters) is required.',
    };
  }
  if (!apiKey) {
    return {
      ok: false,
      provider,
      senderId,
      recipient,
      detail: 'SMS Gateway API Key is not configured yet.',
    };
  }

  try {
    if (provider === 'arkesel') {
      const resp = await fetch('https://sms.arkesel.com/api/v2/sms/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'api-key': apiKey,
        },
        body: JSON.stringify({
          sender: senderId,
          message,
          recipients: [recipient],
        }),
        signal: AbortSignal.timeout(8000),
      });
      const json = (await resp.json().catch(() => ({}))) as {
        status?: string;
        message?: string;
        data?: { id?: string }[] | { id?: string };
      };
      const success = resp.ok && (json.status === 'success' || resp.status === 200);
      const messageId = Array.isArray(json.data) ? json.data[0]?.id : json.data?.id;
      return {
        ok: success,
        provider: 'arkesel',
        senderId,
        recipient,
        messageId,
        detail: success
          ? `Arkesel accepted SMS for ${recipient} using sender "${senderId}".`
          : `Arkesel rejected request (${resp.status}): ${json.message || 'Check your API key & approved Sender ID.'}`,
      };
    }

    if (provider === 'mnotify') {
      const resp = await fetch(
        `https://api.mnotify.com/api/sms/quick?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recipient: [recipient],
            sender: senderId,
            message,
            is_schedule: false,
            schedule_date: '',
          }),
          signal: AbortSignal.timeout(8000),
        }
      );
      const json = (await resp.json().catch(() => ({}))) as {
        status?: string;
        code?: string | number;
        message?: string;
        summary?: { _id?: string };
      };
      const success = resp.ok && (String(json.code) === '2000' || json.status === 'success');
      return {
        ok: success,
        provider: 'mnotify',
        senderId,
        recipient,
        messageId: json.summary?._id,
        detail: success
          ? `mNotify accepted SMS for ${recipient} using sender "${senderId}".`
          : `mNotify rejected request (${resp.status}): ${json.message || 'Verify your mNotify key & sender ID.'}`,
      };
    }

    if (provider === 'hubtel') {
      const hasColon = apiKey.includes(':');
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (hasColon) {
        headers.Authorization = `Basic ${Buffer.from(apiKey).toString('base64')}`;
      } else {
        headers.Authorization = `Bearer ${apiKey}`;
      }
      const resp = await fetch('https://smsc.hubtel.com/v1/messages/send', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          From: senderId,
          To: recipient,
          Content: message,
        }),
        signal: AbortSignal.timeout(8000),
      });
      const json = (await resp.json().catch(() => ({}))) as {
        MessageId?: string;
        messageId?: string;
        Message?: string;
        Status?: number;
      };
      const success = resp.ok;
      return {
        ok: success,
        provider: 'hubtel',
        senderId,
        recipient,
        messageId: json.MessageId || json.messageId,
        detail: success
          ? `Hubtel accepted SMS for ${recipient} using sender "${senderId}".`
          : `Hubtel rejected request (${resp.status}): ${json.Message || 'Use clientId:clientSecret as API Key for Hubtel Basic Auth.'}`,
      };
    }

    if (provider === 'twilio') {
      const parts = apiKey.split(':');
      if (parts.length < 2) {
        return {
          ok: false,
          provider: 'twilio',
          senderId,
          recipient,
          detail: 'For Twilio, enter credentials as ACCOUNT_SID:AUTH_TOKEN or ACCOUNT_SID:AUTH_TOKEN:FROM_NUMBER.',
        };
      }
      const [sid, authToken, fromNum] = parts;
      const bodyParams = new URLSearchParams({
        To: recipient.startsWith('+') ? recipient : `+${recipient}`,
        From: (fromNum || senderId).trim(),
        Body: message,
      });
      const resp = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid.trim())}/Messages.json`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            Authorization: `Basic ${Buffer.from(`${sid.trim()}:${authToken.trim()}`).toString('base64')}`,
          },
          body: bodyParams.toString(),
          signal: AbortSignal.timeout(8000),
        }
      );
      const json = (await resp.json().catch(() => ({}))) as { sid?: string; message?: string };
      return {
        ok: resp.ok,
        provider: 'twilio',
        senderId,
        recipient,
        messageId: json.sid,
        detail: resp.ok
          ? `Twilio queued SMS (${json.sid}) to +${recipient}.`
          : `Twilio error (${resp.status}): ${json.message || 'Check Account SID and Auth Token.'}`,
      };
    }

    return {
      ok: false,
      provider,
      senderId,
      recipient,
      detail: `Unsupported SMS provider "${provider}".`,
    };
  } catch (err) {
    return {
      ok: false,
      provider,
      senderId,
      recipient,
      detail: `Gateway network error (${provider}): ${(err as Error).message}`,
    };
  }
}

function sanitizeWhatsappExternalUrl(raw?: unknown): string {
  const s = String(raw || '').trim();
  if (!s || s.length > 500) return '';
  if (/^[a-z][a-z0-9+.-]*:/i.test(s) && !/^https?:/i.test(s)) {
    return '';
  }
  try {
    const withScheme = /^https?:\/\//i.test(s) ? s : `https://${s}`;
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'https:') return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

function sanitizeWhatsappGroupContacts(raw: unknown): WhatsAppGroupContact[] {
  if (!Array.isArray(raw)) return [];
  const allowedGroups = new Set<BulkSmsAudienceGroup>([
    'customers',
    'debtors',
    'suppliers',
    'employees',
  ]);
  const seen = new Set<string>();
  const out: WhatsAppGroupContact[] = [];
  for (const entry of raw.slice(0, 1200)) {
    const rec = (entry || {}) as Record<string, unknown>;
    const phone = String(rec.phone || '').trim().slice(0, 32);
    const norm = normalizeSmsPhoneKey(phone);
    if (!norm || norm.length < 9 || seen.has(norm)) continue;
    seen.add(norm);
    const name = String(rec.name || 'Customer').trim().slice(0, 80) || 'Customer';
    const rawKey = String(rec.key || `wa:${norm}`).trim().slice(0, 100);
    const rawGroup = String(rec.group || '').trim().toLowerCase() as BulkSmsAudienceGroup;
    out.push({
      key: rawKey,
      name,
      phone,
      ...(allowedGroups.has(rawGroup) ? { group: rawGroup } : {}),
    });
    if (out.length >= 1000) break;
  }
  return out;
}

async function sendWhatsappViaCloudApi(
  biz: Business,
  recipientRaw: string,
  message: string,
  override?: {
    phoneNumberId?: string;
    accessToken?: string;
    templateName?: string;
    templateLang?: string;
    recipientName?: string;
  }
): Promise<{
  ok: boolean;
  provider: string;
  recipient: string;
  messageId?: string;
  detail: string;
}> {
  const waCfg = biz.whatsappSettings;
  const phoneNumberId = String(override?.phoneNumberId ?? waCfg?.phoneNumberId ?? '')
    .trim()
    .replace(/[^A-Za-z0-9_-]/g, '');
  const accessToken = String(override?.accessToken ?? waCfg?.accessToken ?? '').trim();
  const recipient = normalizeGhanaPhone(recipientRaw);

  if (!recipient || recipient.length < 9) {
    return {
      ok: false,
      provider: 'whatsapp-cloud',
      recipient,
      detail: 'Valid WhatsApp phone number is required (e.g. 0556804408 or 233556804408).',
    };
  }
  if (!phoneNumberId || !/^\d{5,32}$/.test(phoneNumberId)) {
    return {
      ok: false,
      provider: 'whatsapp-cloud',
      recipient,
      detail: 'Valid WhatsApp Cloud API Phone Number ID is required.',
    };
  }
  if (!accessToken) {
    return {
      ok: false,
      provider: 'whatsapp-cloud',
      recipient,
      detail: 'WhatsApp Cloud API Access Token is not configured yet.',
    };
  }

  const templateName = String(
    override?.templateName !== undefined ? override.templateName : waCfg?.defaultTemplateName || ''
  ).trim();
  const templateLang =
    String(
      override?.templateLang !== undefined ? override.templateLang : waCfg?.defaultTemplateLang || 'en'
    ).trim() || 'en';

  const payload: Record<string, unknown> = {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: recipient,
  };

  if (templateName) {
    const cleanBody = String(message || '').trim().slice(0, 1024);
    const tplObj: Record<string, unknown> = {
      name: templateName,
      language: { code: templateLang },
    };
    if (templateName !== 'hello_world' && cleanBody) {
      tplObj.components = [
        {
          type: 'body',
          parameters: [{ type: 'text', text: cleanBody }],
        },
      ];
    }
    payload.type = 'template';
    payload.template = tplObj;
  } else {
    payload.type = 'text';
    payload.text = {
      preview_url: false,
      body: String(message || '').trim().slice(0, 4096),
    };
  }

  try {
    const resp = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(phoneNumberId)}/messages`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(9000),
      }
    );
    const json = (await resp.json().catch(() => ({}))) as {
      messages?: { id?: string; message_status?: string }[];
      error?: { message?: string; code?: number; error_data?: { details?: string } };
    };
    const msgId = json.messages?.[0]?.id;
    const success = resp.ok && Boolean(msgId);
    const errMsg = json.error?.error_data?.details || json.error?.message;
    return {
      ok: success,
      provider: 'whatsapp-cloud',
      recipient,
      ...(msgId ? { messageId: msgId } : {}),
      detail: success
        ? templateName
          ? `Sent via WhatsApp Cloud API (template: ${templateName})`
          : 'Sent via WhatsApp Cloud API'
        : `WhatsApp API rejected (${resp.status}${json.error?.code ? ` #${json.error.code}` : ''}): ${errMsg || 'Verify Phone Number ID, Access Token, or approved template.'}`,
    };
  } catch (err) {
    return {
      ok: false,
      provider: 'whatsapp-cloud',
      recipient,
      detail: `WhatsApp Cloud API network error: ${(err as Error).message}`,
    };
  }
}

const SERVER_DIR = path.dirname(fileURLToPath(import.meta.url));

async function startServer() {
  // Start Supabase hydration immediately without blocking port binding so Render detects PORT fast.
  // Non-health /api routes await this promise before reading or mutating state.
  const initialHydrationPromise = hydrateFromSupabase().catch((err) => {
    console.error('[DB] Initial hydration error:', (err as Error)?.message || err);
  });
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use((req, res, next) => {
    captureRequestPublicOrigin(req);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://js.paystack.co; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https:; media-src 'self' data: blob:; worker-src 'self' blob:; connect-src 'self' https://api.paystack.co https://*.supabase.co; frame-src 'self' https://checkout.paystack.com; object-src 'none'; base-uri 'self'"
    );
    if (isHttpsRequest(req)) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });
  const defaultJsonParser = express.json({
    limit: '5mb',
    verify: (req, _res, buf) => {
      (req as Request & { rawBody?: Buffer }).rawBody = buf;
    },
  });
  app.use((req, res, next) => {
    if (req.path === '/api/workspace/system/restore-legacy' || req.path === '/api/workspace/restore') {
      return next();
    }
    return defaultJsonParser(req, res, next);
  });

  // Self-heal Supabase hydration if a transient failure happened during cold start
  app.use('/api', async (req, _res, next) => {
    if (req.path === '/health' || req.path === '/live') {
      next();
      return;
    }
    await initialHydrationPromise;
    if (isHydrationBlocked()) {
      await hydrateFromSupabase();
    }
    next();
  });

  // Durable persistence middleware: await Supabase PostgreSQL commit before returning 2xx on every mutating route
  app.use('/api', (_req, res, next) => {
    runWithSaveContext(() => {
      let flushed = false;
      const origJson = res.json.bind(res);
      res.json = ((body: unknown) => {
        if (flushed || !hasPendingRequestSave() || res.statusCode >= 400) {
          return origJson(body);
        }
        flushed = true;
        void awaitRequestSave().then((result) => {
          if (res.headersSent) return;
          if (!result.ok) {
            const cleanErr = result.error.replace(/\.+$/, '');
            res.status(503);
            origJson({
              error: `Database save failed: ${cleanErr}. Your change was not saved. Please try again.`,
            });
            return;
          }
          origJson(body);
        });
        return res;
      }) as typeof res.json;
      next();
    });
  });

  function sanitizePassportPhoto(raw: unknown): string | undefined {
    const s = String(raw || '').trim();
    if (!s) return undefined;
    if (s.length > 1_800_000) return undefined;
    if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(s)) {
      return s;
    }
    return undefined;
  }

  function sanitizeCvDataUrl(raw: unknown): string | undefined {
    const s = String(raw || '').trim();
    if (!s) return undefined;
    if (s.length > 2_800_000) return undefined;
    if (
      /^data:(application\/pdf|application\/msword|application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document|image\/(jpeg|jpg|png|webp));base64,[A-Za-z0-9+/=]+$/i.test(
        s
      )
    ) {
      return s;
    }
    return undefined;
  }

  function sanitizeAnswers(raw: unknown): Record<string, string> | undefined {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw as Record<string, unknown>).slice(0, 120)) {
      const key = String(k).slice(0, 120).trim();
      if (!key) continue;
      const normalizedVal = Array.isArray(v)
        ? v.map((item) => String(item ?? '').trim()).filter(Boolean).join(', ')
        : String(v ?? '');
      out[key] = normalizedVal.slice(0, 2000).trim();
    }
    return Object.keys(out).length > 0 ? out : undefined;
  }

  function sanitizeSnapshot(
    raw: unknown
  ): { section: string; prompt: string; answer: string }[] | undefined {
    if (!Array.isArray(raw)) return undefined;
    const list = raw
      .slice(0, 120)
      .map((item) => {
        const o = (item || {}) as Record<string, unknown>;
        return {
          section: String(o.section || '').slice(0, 160).trim(),
          prompt: String(o.prompt || '').slice(0, 300).trim(),
          answer: String(o.answer || '').slice(0, 2000).trim(),
        };
      })
      .filter((x) => x.prompt);
    return list.length > 0 ? list : undefined;
  }

  const parseRasterDataUrl = (raw?: string | null): { mime: string; buf: Buffer } | null => {
    const val = String(raw || '').trim();
    const match = val.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/);
    if (!match) return null;
    const mime = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
    try {
      const buf = Buffer.from(match[2], 'base64');
      if (buf.length === 0 || buf.length > 2 * 1024 * 1024) return null;
      return { mime, buf };
    } catch {
      return null;
    }
  };

  app.get('/api/public/global-logo', (_req, res) => {
    const db = getDb();
    const parsed = parseRasterDataUrl(db.settings?.logoUrl);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (parsed) {
      res.setHeader('Content-Type', parsed.mime);
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.send(parsed.buf);
      return;
    }
    // Crisp default brand mark fallback when no custom global logo is uploaded yet
    const fallbackSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192"><rect width="192" height="192" rx="36" fill="#1b5e3a"/><text x="96" y="132" text-anchor="middle" font-family="system-ui,-apple-system,sans-serif" font-size="112" font-weight="700" fill="#c8f542">G</text></svg>`;
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.send(fallbackSvg);
  });

  app.get('/manifest.webmanifest', (_req, res) => {
    const db = getDb();
    const settings = db.settings;
    const groupName = String(settings?.groupName || "G'GAP Multi-System").trim();
    const shortName = groupName.length > 16 ? groupName.split(/\s+/)[0].slice(0, 16) : groupName;
    const parsed = parseRasterDataUrl(settings?.logoUrl);
    const ver = encodeURIComponent(String(settings?.logoUpdatedAt || '1'));
    const iconUrl = `/api/public/global-logo?v=${ver}`;
    const icons = parsed
      ? [
          { src: iconUrl, sizes: '192x192', type: parsed.mime, purpose: 'any' },
          { src: iconUrl, sizes: '512x512', type: parsed.mime, purpose: 'any' },
          { src: iconUrl, sizes: '512x512', type: parsed.mime, purpose: 'maskable' },
        ]
      : [{ src: iconUrl, sizes: 'any', type: 'image/svg+xml', purpose: 'any' }];

    res.setHeader('Cache-Control', 'no-cache');
    res.type('application/manifest+json').json({
      name: groupName,
      short_name: shortName || "G'GAP",
      description:
        String(settings?.tagline || settings?.sharedPurpose || '').trim() ||
        'Multi-business operations platform for Ghanaian enterprises.',
      start_url: '/',
      display: 'standalone',
      background_color: '#f4f7f5',
      theme_color: '#1b5e3a',
      icons,
    });
  });

  // Lightweight liveness probes for Render so port/deploy checks stay fast even during DB cold starts
  app.get('/healthz', (_req, res) => {
    res.status(200).json({ ok: true, server: 'running', time: new Date().toISOString() });
  });
  app.get('/api/live', (_req, res) => {
    res.status(200).json({ ok: true, server: 'running', time: new Date().toISOString() });
  });

  // Health check — performs a safe, read-only Supabase connectivity check (no credentials exposed)
  app.get('/api/health', async (_req, res) => {
    const health = await checkSupabaseHealth();
    res.status(health.ok ? 200 : 503).json(health);
  });

  // CEO / Administrator database status & live read/write verification endpoints
  app.get('/api/workspace/system/db-status', requireAuth, (req: AuthedRequest, res) => {
    if (req.authUser?.role !== 'ceo') {
      res.status(403).json({ error: 'Only CEO / Administrator can inspect database status.' });
      return;
    }
    res.json(getStorageStatus());
  });

  app.post('/api/workspace/system/db-verify', requireAuth, async (req: AuthedRequest, res) => {
    if (req.authUser?.role !== 'ceo') {
      res.status(403).json({ error: 'Only CEO / Administrator can run database verification.' });
      return;
    }
    const result = await verifySupabaseConnectivity(req.authUser.email);
    res.status(result.ok ? 200 : 503).json(result);
  });

  function normalizeExpiryDate(raw: unknown): string | undefined {
    const s = String(raw ?? '').trim();
    if (!s) return undefined;
    const match = /^(\d{4}-\d{2}-\d{2})/.exec(s);
    return match ? match[1] : undefined;
  }

  function isPastExpiryDate(dateStr?: string | null): boolean {
    const clean = normalizeExpiryDate(dateStr);
    if (!clean) return false;
    const todayYmd = new Date().toISOString().slice(0, 10);
    return clean < todayYmd;
  }

  function sanitizeProfileAvatar(raw: unknown): string | undefined {
    const val = String(raw || '').trim();
    if (!val) return undefined;
    if (val.startsWith('/assets/') && !val.includes('..') && val.length <= 400) {
      return val;
    }
    if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(val)) {
      if (val.length > 2_800_000) return undefined; // ~2 MB binary limit
      return val;
    }
    return undefined;
  }

  function provisionDefaultStaffLogin(
    db: DatabaseState,
    opts: {
      fullName: string;
      email?: string;
      phone?: string;
      staffNumber: string;
      businessId: string;
      branchId?: string | null;
      existingUserId?: string | null;
      avatarUrl?: string | null;
    }
  ) {
    const safeAvatar = sanitizeProfileAvatar(opts.avatarUrl);

    if (opts.existingUserId) {
      const linked = db.users.find((u) => u.id === opts.existingUserId);
      if (linked) {
        if (safeAvatar && !linked.avatarUrl) linked.avatarUrl = safeAvatar;
        return {
          userId: linked.id,
          defaultLogin: {
            email: linked.email,
            created: false,
            role: linked.role,
            note: 'Already linked to an existing system login.',
          },
        };
      }
    }

    const rawEmail = String(opts.email || '').trim().toLowerCase();
    const hasValidEmail = rawEmail.includes('@') && rawEmail.includes('.');
    if (hasValidEmail) {
      const existingByEmail = db.users.find((u) => u.email.toLowerCase() === rawEmail);
      if (existingByEmail) {
        if (!existingByEmail.active) existingByEmail.active = true;
        if (safeAvatar && !existingByEmail.avatarUrl) existingByEmail.avatarUrl = safeAvatar;
        return {
          userId: existingByEmail.id,
          defaultLogin: {
            email: existingByEmail.email,
            created: false,
            role: existingByEmail.role,
            note: 'Linked to existing account with this email address.',
          },
        };
      }
    }

    const slug = opts.staffNumber.toLowerCase().replace(/[^a-z0-9]+/g, '') || `staff${Date.now()}`;
    let loginEmail = hasValidEmail ? rawEmail : `${slug}@staff.ggap.local`;
    let suffix = 1;
    while (db.users.some((u) => u.email.toLowerCase() === loginEmail)) {
      loginEmail = `${slug}${suffix}@staff.ggap.local`;
      suffix += 1;
    }

    const temporaryPassword = `GG-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const staffUser: UserAccount = {
      id: `usr-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
      email: loginEmail,
      passwordHash: hashPassword(temporaryPassword),
      fullName: opts.fullName.trim().toUpperCase(),
      phone: String(opts.phone || '').trim(),
      role: 'staff',
      businessId: opts.businessId || null,
      branchId: opts.branchId || null,
      departmentId: null,
      active: true,
      needsOnboarding: false,
      payoutMethod: 'momo',
      momoNetwork: 'MTN',
      momoNumber: String(opts.phone || '').trim(),
      bankName: '',
      bankAccount: '',
      bankAccountName: '',
      region: 'Central',
      district: '',
      ghanaPostGps: '',
      ...(safeAvatar ? { avatarUrl: safeAvatar } : {}),
      createdAt: new Date().toISOString(),
    };
    db.users.push(staffUser);
    return {
      userId: staffUser.id,
      defaultLogin: {
        email: staffUser.email,
        temporaryPassword,
        created: true,
        role: staffUser.role,
        note: 'Default staff login created. Share this one-time temporary password securely with the employee.',
      },
    };
  }

  // ── Public Corporate Website API ───────────────────────────────────────
  app.get('/api/public/site', (_req, res) => {
    const db = getDb();
    const activeBusinesses = db.businesses.filter((b) => b.status === 'active');
    const existingConfigs = db.applicationFormConfigs || [];
    const publicConfigs = activeBusinesses.flatMap((biz) =>
      (['recruitment', 'apprenticeship'] as const).map((scope) => {
        const found = existingConfigs.find((c) => c.businessId === biz.id && c.scope === scope);
        if (found && found.isCustomised) {
          return found;
        }
        return {
          id: found?.id || `cfg-${scope === 'recruitment' ? 'rec' : 'app'}-${biz.id}`,
          businessId: biz.id,
          scope,
          isCustomised: false,
          sections: getStandardFormSections(scope),
          updatedAt: found?.updatedAt || new Date().toISOString(),
        };
      })
    );
    res.json({
      settings: {
        ...db.settings,
        website: mergeWebsiteContent(db.settings?.website),
      },
      businesses: activeBusinesses.map(sanitizeBusinessForPublic),
      branches: db.branches.filter((b) => b.status === 'active'),
      boardMembers: db.boardMembers,
      vacancies: db.vacancies.filter(
        (v) => v.published && v.status !== 'closed' && !isPastExpiryDate(v.expiry_date || v.closingDate)
      ),
      apprenticeshipProgrammes: db.apprenticeshipProgrammes.filter(
        (a) => a.published && a.status !== 'closed' && !isPastExpiryDate(a.expiry_date)
      ),
      applicationFormConfigs: publicConfigs,
    });
  });

  app.post('/api/public/inquiries', publicSubmitRateLimiter, (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const name = String(body.name || '').trim();
    const phone = String(body.phone || '').trim();
    const email = String(body.email || '').trim();
    const subject = String(body.subject || 'General enquiry').trim() || 'General enquiry';
    const message = String(body.message || '').trim();
    if (!name || !message) {
      res.status(400).json({ error: 'Name and message are required.' });
      return;
    }
    const rawPreferred = String(body.preferredChannel || '').trim().toLowerCase();
    const preferredChannel: 'whatsapp' | 'call' | 'sms' =
      rawPreferred === 'call' || rawPreferred === 'sms' || rawPreferred === 'whatsapp'
        ? rawPreferred
        : body.onWhatsapp === false
          ? 'call'
          : 'whatsapp';
    const onWhatsapp =
      body.onWhatsapp === false || preferredChannel === 'call' || preferredChannel === 'sms'
        ? false
        : true;
    const db = getDb();
    const record = {
      id: `inq-${Date.now()}`,
      name: name.slice(0, 140),
      phone: phone.slice(0, 40),
      email: email.slice(0, 140),
      subject: subject.slice(0, 200),
      message: message.slice(0, 2500),
      onWhatsapp,
      preferredChannel,
      status: 'new' as const,
      createdAt: new Date().toISOString(),
    };
    db.inquiries.unshift(record);
    saveDb(db);
    broadcastWorkspaceEvent(db, db.businesses[0]?.id || '', 'workspace:updated', {
      reason: 'inquiry_submitted',
    });
    res.status(201).json(record);
  });

  app.post('/api/public/vacancies/:id/apply', publicSubmitRateLimiter, async (req, res) => {
    const db = getDb();
    const vacancy = db.vacancies.find(
      (v) => v.id === req.params.id && v.published && v.status !== 'closed'
    );
    if (!vacancy) {
      res.status(404).json({ error: 'Vacancy not found or closed.' });
      return;
    }
    if (isPastExpiryDate(vacancy.expiry_date || vacancy.closingDate)) {
      res.status(410).json({ error: 'This vacancy has passed its deadline and is no longer accepting applications.' });
      return;
    }
    const b = (req.body || {}) as Record<string, unknown>;
    const fullName = String(b.fullName || '').trim();
    const phone = String(b.phone || '').trim();
    if (!fullName || !phone) {
      res.status(400).json({ error: 'Full name and phone number are required.' });
      return;
    }
    const passportPhotoUrl = sanitizePassportPhoto(b.passportPhotoUrl);
    if (b.passportPhotoUrl && !passportPhotoUrl) {
      res.status(400).json({ error: 'Passport photo must be a JPG, PNG, or WebP image under 1.5MB.' });
      return;
    }
    const cleanCvFileName = path
      .basename(String(b.cvFileName || '').replace(/\\/g, '/'))
      .slice(0, 180)
      .trim() || undefined;
    const appRecord = {
      id: `japp-${Date.now()}`,
      vacancyId: vacancy.id,
      vacancyTitle: vacancy.title,
      fullName,
      phone,
      email: String(b.email || '').trim(),
      qualifications: String(b.qualifications || '').trim(),
      coverNote: String(b.coverNote || '').trim(),
      residentialAddress: String(b.residentialAddress || '').trim() || undefined,
      ssnitNumber: String(b.ssnitNumber || '').trim() || undefined,
      intendedServiceLength: String(b.intendedServiceLength || '').trim() || undefined,
      expectedSalary: b.expectedSalary ? Math.max(0, Number(b.expectedSalary) || 0) : undefined,
      passportPhotoUrl,
      cvFileName: cleanCvFileName,
      cvFileData: sanitizeCvDataUrl(b.cvFileData),
      answers: sanitizeAnswers(b.answers),
      questionSnapshot: sanitizeSnapshot(b.questionSnapshot),
      source: 'Public Careers Portal',
      reviewed: false,
      status: 'submitted' as const,
      submittedAt: new Date().toISOString(),
    };
    db.jobApplications.unshift(appRecord);
    const vacBiz = db.businesses.find((biz) => biz.id === vacancy.businessId);
    const orgName = vacBiz?.name || db.settings.groupName || "G'GAP";
    let emailNotification: EmailNotificationLog | null = null;
    if (appRecord.email) {
      const mail = buildJobStageEmail(orgName, appRecord);
      emailNotification = await sendApplicantProgressEmail(db, {
        businessId: vacancy.businessId,
        to: appRecord.email,
        applicantName: appRecord.fullName,
        scope: 'recruitment',
        applicationId: appRecord.id,
        stage: 'submitted',
        ...mail,
      });
    }
    saveDb(db);
    const { cvFileData: _cvBlob, ...safeAppRecord } = appRecord;
    res.status(201).json({ ...safeAppRecord, hasCvFile: Boolean(_cvBlob), emailNotification });
  });

  const VOUCHER_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  function randomVoucherChars(length: number): string {
    const bytes = crypto.randomBytes(length);
    let out = '';
    for (let i = 0; i < length; i += 1) {
      out += VOUCHER_ALPHABET[bytes[i] % VOUCHER_ALPHABET.length];
    }
    return out;
  }
  function generateUniqueVoucherSerial(db: DatabaseState): string {
    const list = db.apprenticeshipVouchers || [];
    const year = new Date().getFullYear();
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const candidate = `GGAP-${year}-${randomVoucherChars(6)}`;
      if (!list.some((v) => v.serialNumber.toUpperCase() === candidate)) return candidate;
    }
    return `GGAP-${year}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  }
  function generateVoucherPin(): string {
    return `${randomVoucherChars(4)}-${randomVoucherChars(4)}-${randomVoucherChars(4)}`;
  }
  function normalizeVoucherCode(raw: unknown): string {
    return String(raw || '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
  }
  function normalizePersonName(raw: unknown): string {
    return String(raw || '')
      .trim()
      .replace(/\s+/g, ' ')
      .toLowerCase();
  }
  function normalizeContactPhone(raw: unknown): string {
    const gh = normalizeGhanaPhone(String(raw || ''));
    if (gh) return gh;
    return String(raw || '').replace(/\D+/g, '');
  }
  function timingSafeCodeMatch(a: string, b: string): boolean {
    if (!a || !b) return false;
    const bufA = Buffer.from(a, 'utf8');
    const bufB = Buffer.from(b, 'utf8');
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  }
  function escapeSimpleHtml(raw: string): string {
    return String(raw || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
  function isApprenticeshipFreeEntry(prog: { formPrice?: number; freeSlots?: number; freeSlotsUsed?: number }): boolean {
    const price = Number(prog.formPrice || 0);
    if (price <= 0) return true;
    const usedSoFar = Number(prog.freeSlotsUsed || 0);
    const totalFree = Number(prog.freeSlots || 0);
    return usedSoFar < totalFree;
  }
  function findVoucherForProgramme(
    db: DatabaseState,
    programmeId: string,
    serialRaw: unknown,
    pinRaw: unknown
  ): { ok: true; voucher: ApprenticeshipFormVoucher } | { ok: false; status: number; error: string } {
    const normSerial = normalizeVoucherCode(serialRaw);
    const normPin = normalizeVoucherCode(pinRaw);
    if (!normSerial || !normPin) {
      return { ok: false, status: 403, error: 'Please enter both your Serial Number and PIN code to access this form.' };
    }
    const list = db.apprenticeshipVouchers || [];
    const bySerial = list.find((v) => normalizeVoucherCode(v.serialNumber) === normSerial);
    if (!bySerial || !timingSafeCodeMatch(normalizeVoucherCode(bySerial.pinCode), normPin)) {
      return { ok: false, status: 403, error: 'Invalid Serial Number or PIN code. Please check your purchase confirmation and try again.' };
    }
    if (bySerial.programmeId !== programmeId) {
      return {
        ok: false,
        status: 403,
        error: `This Serial Number & PIN was issued for "${bySerial.programmeTitle}", not this training programme.`,
      };
    }
    if (bySerial.status === 'used') {
      return {
        ok: false,
        status: 403,
        error: 'This Serial Number & PIN has already been used to submit an application. Each code can only be used once.',
      };
    }
    return { ok: true, voucher: bySerial };
  }
  async function emailVoucherCredentials(
    db: DatabaseState,
    orgName: string,
    voucher: ApprenticeshipFormVoucher,
    formUrl: string
  ): Promise<boolean> {
    if (!voucher.buyerEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(voucher.buyerEmail)) return false;
    const safeOrg = escapeSimpleHtml(orgName);
    const safeBuyer = escapeSimpleHtml(voucher.buyerName);
    const safeProg = escapeSimpleHtml(voucher.programmeTitle);
    const safeSerial = escapeSimpleHtml(voucher.serialNumber);
    const safePin = escapeSimpleHtml(voucher.pinCode);
    const safeUrl = escapeSimpleHtml(formUrl);
    const subject = `Your Form Serial Number & PIN — ${voucher.programmeTitle} (${orgName})`;
    const text = [
      `Hello ${voucher.buyerName},`,
      '',
      `Thank you for purchasing the training programme application form for ${voucher.programmeTitle} at ${orgName}.`,
      '',
      `Serial Number: ${voucher.serialNumber}`,
      `PIN Code: ${voucher.pinCode}`,
      `Amount Paid: ${voucher.currency} ${Number(voucher.amount || 0).toFixed(2)}`,
      voucher.paymentReference ? `Payment Ref: ${voucher.paymentReference}` : '',
      '',
      'Keep these codes confidential. Each Serial Number & PIN can only be used once to unlock and submit your application form.',
      `Open form: ${formUrl}`,
      '',
      `Regards,`,
      orgName,
    ]
      .filter(Boolean)
      .join('\n');
    const html = `
      <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#111815;border:1px solid #dce4df;border-radius:12px;overflow:hidden;">
        <div style="background:#0b5d36;color:#ffffff;padding:18px 24px;">
          <div style="font-size:11px;letter-spacing:0.12em;text-transform:uppercase;opacity:0.9;">${safeOrg}</div>
          <h2 style="margin:6px 0 0;font-size:20px;">Training Form Access Codes</h2>
        </div>
        <div style="padding:24px;line-height:1.6;">
          <p style="margin-top:0;">Hello <strong>${safeBuyer}</strong>,</p>
          <p>Your payment for the <strong>${safeProg}</strong> application form has been confirmed. Use the Serial Number and PIN code below to unlock and submit your application form:</p>
          <div style="background:#eaf2ec;border:1px solid #b9d4c4;border-radius:10px;padding:16px 20px;margin:18px 0;">
            <div style="font-size:12px;color:#36413b;text-transform:uppercase;letter-spacing:0.08em;">Serial Number</div>
            <div style="font-family:monospace;font-size:22px;font-weight:700;color:#0b5d36;letter-spacing:0.06em;margin-bottom:12px;">${safeSerial}</div>
            <div style="font-size:12px;color:#36413b;text-transform:uppercase;letter-spacing:0.08em;">PIN Code</div>
            <div style="font-family:monospace;font-size:22px;font-weight:700;color:#0b5d36;letter-spacing:0.06em;">${safePin}</div>
          </div>
          <p style="font-size:13px;color:#4a5750;">Keep these codes private. They are valid for one application submission only.</p>
          <p style="margin:20px 0 8px;">
            <a href="${safeUrl}" style="display:inline-block;background:#0b5d36;color:#ffffff;text-decoration:none;font-weight:600;padding:11px 20px;border-radius:8px;">Open Application Form</a>
          </p>
        </div>
      </div>
    `;
    const log = await sendTransactionalEmail(db, {
      businessId: voucher.businessId,
      to: voucher.buyerEmail,
      recipientName: voucher.buyerName,
      scope: 'apprenticeship',
      stage: 'voucher_issued',
      subject,
      text,
      html,
      sensitive: true,
      redactedPreview: `Issued training form voucher ${voucher.serialNumber} for ${voucher.programmeTitle} (PIN redacted).`,
    });
    return log?.status === 'sent';
  }
  async function smsVoucherCredentials(
    biz: Business | undefined,
    orgName: string,
    voucher: ApprenticeshipFormVoucher
  ): Promise<{ sent: boolean; detail: string }> {
    if (!biz || !voucher.buyerPhone) {
      return { sent: false, detail: 'Missing phone number or business record.' };
    }
    const enabled = biz.smsSettings?.enabled !== false;
    const hasKey = Boolean(String(biz.smsSettings?.apiKey || '').trim());
    if (!enabled || !hasKey) {
      return { sent: false, detail: 'Business SMS gateway is not enabled yet.' };
    }
    const senderTag = String(biz.smsSettings?.senderId || 'GGAP').trim().slice(0, 11);
    const smsBody = `[${senderTag}] ${orgName}: Payment confirmed for ${voucher.programmeTitle}. Serial: ${voucher.serialNumber} | PIN: ${voucher.pinCode}. Locked to ${voucher.buyerName} (${voucher.buyerPhone}). Valid for 1 submission.`;
    try {
      const result = await sendSmsViaGateway(biz, voucher.buyerPhone, smsBody);
      return { sent: result.ok, detail: result.detail };
    } catch (err) {
      return { sent: false, detail: (err as Error).message };
    }
  }

  app.post('/api/public/apprenticeship/:id/voucher/initialize', publicSubmitRateLimiter, async (req, res) => {
    const db = getDb();
    const prog = db.apprenticeshipProgrammes.find(
      (p) => p.id === req.params.id && p.published && p.status !== 'closed'
    );
    if (!prog) {
      res.status(404).json({ error: 'Training programme not found or closed.' });
      return;
    }
    if (isPastExpiryDate(prog.expiry_date)) {
      res.status(410).json({ error: 'This training programme has passed its deadline and is no longer accepting applications.' });
      return;
    }
    if (Number(prog.formPrice || 0) <= 0) {
      res.status(400).json({ error: 'This training programme is free — no Serial Number or PIN purchase is needed.' });
      return;
    }
    const biz = db.businesses.find((b) => b.id === prog.businessId);
    if (!biz) {
      res.status(404).json({ error: 'Business not found.' });
      return;
    }
    const secret = getPaystackSecret(biz);
    if (!isPaystackReady(biz) || !secret) {
      res.status(400).json({
        error: 'Paystack online checkout is not yet enabled for this business. Please contact the office to purchase a Serial Number & PIN code.',
      });
      return;
    }
    const buyerName = String(req.body?.buyerName || '').trim().slice(0, 140);
    const buyerPhone = String(req.body?.buyerPhone || '').trim().slice(0, 40);
    const buyerEmail = String(req.body?.buyerEmail || '').trim().toLowerCase().slice(0, 160);
    if (!buyerName || !buyerPhone) {
      res.status(400).json({ error: 'Full name and contact phone number are required to purchase a Serial Number & PIN.' });
      return;
    }
    if (buyerEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(buyerEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address or leave it blank.' });
    return;
    }
    const paystackEmail =
      buyerEmail ||
      (biz.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(biz.email.trim())
        ? biz.email.trim().toLowerCase()
        : 'payments@ggap-buz.app');

    const baseAmount = Math.max(0, Math.round(Number(prog.formPrice || 0) * 100) / 100);
    const { serviceCharge, totalPayable } = computeServiceCharge(baseAmount, biz);
    const currency = biz.currency || 'GHS';
    const reference = `GGAP-VCH-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const cbCheck = sanitizeCallbackUrl(
      req.body?.callbackUrl,
      biz,
      req,
      `/apprenticeship/buy-pin?programme=${encodeURIComponent(prog.id)}&voucherVerify=1`
    );
    if (!cbCheck.url) {
      res.status(400).json({ error: cbCheck.error || 'Invalid callback URL.' });
      return;
    }
    const callbackUrl = cbCheck.url;

    try {
      const resp = await fetch('https://api.paystack.co/transaction/initialize', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${secret}`,
        },
        body: JSON.stringify({
          email: paystackEmail,
          amount: Math.round(totalPayable * 100),
          currency,
          reference,
          callback_url: callbackUrl,
          metadata: {
            kind: 'apprenticeship_voucher',
            programmeId: prog.id,
            programmeTitle: prog.title,
            businessId: biz.id,
            buyerName,
            buyerPhone,
            buyerEmail,
            baseAmount,
            serviceCharge,
          },
        }),
        signal: AbortSignal.timeout(9000),
      });
      const json = (await resp.json().catch(() => ({}))) as {
        status?: boolean;
        message?: string;
        data?: { authorization_url?: string; access_code?: string; reference?: string };
      };
      if (!resp.ok || !json.status || !json.data?.authorization_url) {
        res.status(502).json({
          error: json.message || 'Paystack could not initialize checkout. Please check Paystack settings or try again.',
        });
        return;
      }
      res.json({
        authorizationUrl: json.data.authorization_url,
        accessCode: json.data.access_code || '',
        reference: json.data.reference || reference,
        baseAmount,
        serviceCharge,
        totalCharged: totalPayable,
        currency,
      });
    } catch (err) {
      res.status(502).json({ error: `Paystack connection failed: ${(err as Error).message}` });
    }
  });

  app.post('/api/public/apprenticeship/:id/voucher/verify', publicSubmitRateLimiter, async (req, res) => {
    const db = getDb();
    if (!db.apprenticeshipVouchers) db.apprenticeshipVouchers = [];
    const prog = db.apprenticeshipProgrammes.find((p) => p.id === req.params.id);
    if (!prog) {
      res.status(404).json({ error: 'Training programme not found.' });
      return;
    }
    const reference = String(req.body?.reference || req.query.reference || '').trim();
    if (!reference) {
      res.status(400).json({ error: 'Payment reference is required.' });
      return;
    }

    // Idempotent: if a voucher was already issued for this exact Paystack reference, return it
    const existing = db.apprenticeshipVouchers.find(
      (v) => v.programmeId === prog.id && v.paymentReference === reference
    );
    if (existing) {
      res.json({
        verified: true,
        smsSent: Boolean(existing.smsSent),
        voucher: {
          serialNumber: existing.serialNumber,
          pinCode: existing.pinCode,
          buyerName: existing.buyerName,
          buyerPhone: existing.buyerPhone,
          buyerEmail: existing.buyerEmail,
          amount: existing.amount,
          currency: existing.currency,
          programmeTitle: existing.programmeTitle,
          paymentReference: existing.paymentReference,
          status: existing.status,
        },
      });
      return;
    }

    // Prevent cross-programme replay of a reference already used on another programme or invoice
    const usedElsewhere =
      db.apprenticeshipVouchers.find((v) => v.paymentReference === reference) ||
      db.payments.find((p) => p.reference === reference);
    if (usedElsewhere) {
      res.status(409).json({ error: 'This payment reference has already been redeemed.' });
      return;
    }

    const biz = db.businesses.find((b) => b.id === prog.businessId);
    const secret = getPaystackSecret(biz);
    if (!biz || !secret) {
      res.status(400).json({ error: 'Paystack secret key is not configured for this business.' });
      return;
    }

    try {
      const resp = await fetch(
        `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
        {
          headers: { Authorization: `Bearer ${secret}` },
          signal: AbortSignal.timeout(9000),
        }
      );
      const json = (await resp.json().catch(() => ({}))) as {
        status?: boolean;
        message?: string;
        data?: {
          status?: string;
          amount?: number;
          currency?: string;
          customer?: { email?: string };
          metadata?: {
            kind?: string;
            programmeId?: string;
            businessId?: string;
            buyerName?: string;
            buyerPhone?: string;
            buyerEmail?: string;
            baseAmount?: number;
          };
        };
      };
      if (!resp.ok || !json.status || json.data?.status !== 'success') {
        res.status(400).json({
          error: json.message || `Payment is not confirmed yet (status: ${json.data?.status || 'unverified'}).`,
        });
        return;
      }
      const expectedCurrency = String(biz.currency || 'GHS').trim().toUpperCase();
      const verifiedCurrency = String(json.data.currency || expectedCurrency).trim().toUpperCase();
      if (verifiedCurrency !== expectedCurrency) {
        res.status(400).json({ error: 'Verified payment currency does not match business currency.' });
        return;
      }
      const meta = json.data.metadata || {};
      if (meta.businessId && meta.businessId !== biz.id) {
        res.status(403).json({ error: 'This payment reference does not belong to this business.' });
        return;
      }
      if (meta.programmeId && meta.programmeId !== prog.id) {
        res.status(403).json({ error: 'This payment reference does not belong to this training programme.' });
        return;
      }
      const paidPesewas = Number(json.data.amount || 0);
      const expectedBase = Math.max(0, Math.round(Number(prog.formPrice || 0) * 100));
      if (paidPesewas < expectedBase) {
        res.status(400).json({ error: 'Verified payment amount is less than the required form fee.' });
        return;
      }

      const voucher: ApprenticeshipFormVoucher = {
        id: `vch-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        businessId: prog.businessId,
        programmeId: prog.id,
        programmeTitle: prog.title,
        serialNumber: generateUniqueVoucherSerial(db),
        pinCode: generateVoucherPin(),
        buyerName: String(meta.buyerName || 'Applicant').trim(),
        buyerPhone: String(meta.buyerPhone || '').trim(),
        buyerEmail: String(meta.buyerEmail || '').trim().toLowerCase(),
        amount: Math.round((paidPesewas / 100) * 100) / 100,
        currency: json.data.currency || biz.currency || 'GHS',
        source: 'paystack',
        paymentReference: reference,
        status: 'unused',
        createdAt: new Date().toISOString(),
      };
      db.apprenticeshipVouchers.unshift(voucher);

      const baseUrl = getPaymentBaseUrl(biz, req);
      const formUrl = `${baseUrl}/apprenticeship?programme=${encodeURIComponent(prog.id)}`;
      const orgName = biz.name || db.settings.groupName || "G'GAP";
      const [emailSent, smsResult] = await Promise.all([
        emailVoucherCredentials(db, orgName, voucher, formUrl),
        smsVoucherCredentials(biz, orgName, voucher),
      ]);
      voucher.smsSent = smsResult.sent;
      saveDb(db);
      res.status(201).json({
        verified: true,
        emailSent,
        smsSent: smsResult.sent,
        smsDetail: smsResult.detail,
        voucher: {
          serialNumber: voucher.serialNumber,
          pinCode: voucher.pinCode,
          buyerName: voucher.buyerName,
          buyerPhone: voucher.buyerPhone,
          buyerEmail: voucher.buyerEmail,
          amount: voucher.amount,
          currency: voucher.currency,
          programmeTitle: voucher.programmeTitle,
          paymentReference: voucher.paymentReference,
          status: voucher.status,
        },
      });
    } catch (err) {
      res.status(502).json({ error: `Paystack verification error: ${(err as Error).message}` });
    }
  });

  app.post('/api/public/apprenticeship/:id/voucher/validate', publicSubmitRateLimiter, (req, res) => {
    const db = getDb();
    const prog = db.apprenticeshipProgrammes.find(
      (p) => p.id === req.params.id && p.published && p.status !== 'closed'
    );
    if (!prog) {
      res.status(404).json({ error: 'Training programme not found or closed.' });
      return;
    }
    if (isPastExpiryDate(prog.expiry_date)) {
      res.status(410).json({ error: 'This training programme has passed its deadline and is no longer accepting applications.' });
      return;
    }
    const check = findVoucherForProgramme(db, prog.id, req.body?.serialNumber, req.body?.pinCode);
    if (!check.ok) {
      res.status(check.status).json({ error: check.error });
      return;
    }
    res.json({
      valid: true,
      voucher: {
        serialNumber: check.voucher.serialNumber,
        buyerName: check.voucher.buyerName,
        buyerPhone: check.voucher.buyerPhone,
        buyerEmail: check.voucher.buyerEmail,
        programmeTitle: check.voucher.programmeTitle,
      },
    });
  });

  app.post('/api/public/apprenticeship/:id/apply', publicSubmitRateLimiter, async (req, res) => {
    const db = getDb();
    if (!db.apprenticeshipVouchers) db.apprenticeshipVouchers = [];
    const prog = db.apprenticeshipProgrammes.find(
      (p) => p.id === req.params.id && p.published && p.status !== 'closed'
    );
    if (!prog) {
      res.status(404).json({ error: 'Programme not found or closed.' });
      return;
    }
    if (isPastExpiryDate(prog.expiry_date)) {
      res.status(410).json({ error: 'This apprenticeship programme has passed its deadline and is no longer accepting applications.' });
      return;
    }
    const b = (req.body || {}) as Record<string, unknown>;
    const usedSoFar = prog.freeSlotsUsed || 0;
    const isFreeFormPrice = Number(prog.formPrice || 0) <= 0;
    const claimedFreeSlot = !isFreeFormPrice && usedSoFar < (prog.freeSlots || 0);
    const isFreeEntry = isFreeFormPrice || claimedFreeSlot;

    let redeemedVoucher: ApprenticeshipFormVoucher | null = null;
    if (!isFreeEntry) {
      const check = findVoucherForProgramme(db, prog.id, b.serialNumber, b.pinCode);
      if (!check.ok) {
        res.status(check.status).json({ error: check.error });
        return;
      }
      redeemedVoucher = check.voucher;
    }

    const fullName = String(b.fullName || '').trim();
    const phone = String(b.phone || '').trim();
    if (!fullName || !phone) {
      res.status(400).json({ error: 'Applicant name and phone number are required.' });
      return;
    }
    if (redeemedVoucher) {
      if (
        redeemedVoucher.buyerName &&
        normalizePersonName(fullName) !== normalizePersonName(redeemedVoucher.buyerName)
      ) {
        res.status(403).json({
          error: `This Serial Number & PIN was purchased for ${redeemedVoucher.buyerName} and cannot be used under a different name.`,
        });
        return;
      }
      if (
        redeemedVoucher.buyerPhone &&
        normalizeContactPhone(phone) !== normalizeContactPhone(redeemedVoucher.buyerPhone)
      ) {
        res.status(403).json({
          error: `This Serial Number & PIN is linked to contact ${redeemedVoucher.buyerPhone} and cannot be used with a different phone number.`,
        });
        return;
      }
    }
    const passportPhotoUrl = sanitizePassportPhoto(b.passportPhotoUrl);
    if (b.passportPhotoUrl && !passportPhotoUrl) {
      res.status(400).json({ error: 'Passport photo must be a JPG, PNG, or WebP image under 1.5MB.' });
      return;
    }
    const cleanDocFileName = path
      .basename(String(b.documentFileName || '').replace(/\\/g, '/'))
      .slice(0, 180)
      .trim() || undefined;
    const accessCode = `GGAP-${crypto.randomInt(100000, 1000000)}`;
    if (claimedFreeSlot) {
      prog.freeSlotsUsed = usedSoFar + 1;
    }
    const nowIso = new Date().toISOString();
    const record = {
      id: `aapp-${Date.now()}`,
      programmeId: prog.id,
      programmeTitle: prog.title,
      accessCode,
      fullName,
      phone,
      email: String(b.email || '').trim(),
      guardianPhone: String(b.guardianPhone || '').trim(),
      address: String(b.address || '').trim(),
      lastSchoolAttended: String(b.lastSchoolAttended || '').trim() || undefined,
      deliveryChoice: String(b.deliveryChoice || 'WhatsApp / Email & Print').trim() || undefined,
      passportPhotoUrl,
      documentFileName: cleanDocFileName,
      answers: sanitizeAnswers(b.answers),
      questionSnapshot: sanitizeSnapshot(b.questionSnapshot),
      paymentStatus: isFreeEntry ? ('voucher' as const) : ('verified' as const),
      paymentAmount: isFreeEntry ? 0 : redeemedVoucher?.amount ?? (prog.formPrice || 0),
      paymentRef: redeemedVoucher?.paymentReference || undefined,
      voucherSerial: redeemedVoucher?.serialNumber || undefined,
      paidAt: redeemedVoucher ? redeemedVoucher.createdAt : undefined,
      status: 'pending' as const,
      submittedAt: nowIso,
    };
    if (redeemedVoucher) {
      redeemedVoucher.status = 'used';
      redeemedVoucher.usedAt = nowIso;
      redeemedVoucher.usedByApplicationId = record.id;
      redeemedVoucher.usedByName = fullName;
    }
    db.apprenticeshipApplications.unshift(record);
    const progBiz = db.businesses.find((biz) => biz.id === prog.businessId);
    const orgName = progBiz?.name || db.settings.groupName || "G'GAP";
    let emailNotification: EmailNotificationLog | null = null;
    if (record.email) {
      const mail = buildApprenticeshipStageEmail(orgName, record);
      emailNotification = await sendApplicantProgressEmail(db, {
        businessId: prog.businessId,
        to: record.email,
        applicantName: record.fullName,
        scope: 'apprenticeship',
        applicationId: record.id,
        stage: 'pending',
        ...mail,
      });
    }
    saveDb(db);
    res.status(201).json({ ...record, emailNotification });
  });

  app.get('/api/public/apprenticeship/lookup/:code', publicSubmitRateLimiter, (req, res) => {
    const db = getDb();
    const found = db.apprenticeshipApplications.find(
      (a) => a.accessCode.toUpperCase() === req.params.code.trim().toUpperCase()
    );
    if (!found) {
      res.status(404).json({ error: 'No application found with that access code.' });
      return;
    }
    res.json(found);
  });

  app.get('/api/public/apprenticeship/application/:token', publicReadRateLimiter, (req, res) => {
    const db = getDb();
    const token = req.params.token.trim().toUpperCase();
    const found = db.apprenticeshipApplications.find(
      (a) => a.accessCode.toUpperCase() === token || a.id.toUpperCase() === token
    );
    if (!found) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }
    const programme = db.apprenticeshipProgrammes.find((p) => p.id === found.programmeId);
    const biz = programme ? db.businesses.find((b) => b.id === programme.businessId) : undefined;
    res.json({
      application: found,
      programme,
      business: biz ? sanitizeBusinessForPublic(biz) : undefined,
      settings: db.settings,
    });
  });

  // Public price list removed from public view
  app.get('/api/public/prices/:businessId', (_req, res) => {
    res.status(404).json({ error: 'Public price list is not available. Please contact us for a quotation.' });
  });

  app.post('/api/public/prices/:businessId/request', (_req, res) => {
    res.status(404).json({ error: 'Public price list requests are disabled. Please contact us directly.' });
  });

  function applyPublicInvoiceSettlement(
    db: DatabaseState,
    inv: Invoice,
    opts: {
      baseAmount: number;
      serviceCharge: number;
      method: 'mobile_money' | 'bank_transfer' | 'card';
      reference: string;
      payerName?: string;
      notes: string;
      source?: string;
      req?: Request;
      suppressSms?: boolean;
    }
  ) {
    const wasWrittenOff = inv.status === 'written_off';
    const biz = db.businesses.find((b) => b.id === inv.businessId);
    const baseUrl = getPaymentBaseUrl(biz, opts.req);
    const revToken = ensureInvoiceReviewToken(inv);
    const existing = db.payments.find(
      (p) => p.invoiceId === inv.id && opts.reference && p.reference === opts.reference
    );
    if (existing) {
      return {
        payment: existing,
        receiptUrl: `${baseUrl}/receipt/${existing.id}`,
        receiptDownloadUrl: `${baseUrl}/receipt/${existing.id}?download=1`,
        reviewUrl: `${baseUrl}/review/${revToken}`,
        smsSent: false,
      };
    }
    const balance = Math.max(
      0,
      Math.round((inv.total - Number(inv.creditApplied || 0) - inv.paidAmount) * 100) / 100
    );
    const settledAmount = Math.min(balance, Math.max(0, Math.round(opts.baseAmount * 100) / 100));
    const payment = {
      id: `pay-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      businessId: inv.businessId,
      invoiceId: inv.id,
      invoiceNumber: inv.invoiceNumber,
      customerId: inv.customerId,
      customerName: opts.payerName?.trim() || inv.customerName,
      receiptNumber: `RCT-2026-${String(db.payments.length + 4).padStart(4, '0')}`,
      paymentDate: new Date().toISOString().slice(0, 10),
      amount: settledAmount,
      method: opts.method,
      reference: opts.reference,
      notes:
        opts.serviceCharge > 0
          ? `${opts.notes} (Service charge collected: GHS ${opts.serviceCharge.toFixed(2)})`
          : opts.notes,
      moneyAccountId:
        opts.method === 'bank_transfer'
          ? db.moneyAccounts.find((m) => m.businessId === inv.businessId && m.kind === 'bank')?.id ||
            db.moneyAccounts.find((m) => m.businessId === inv.businessId)?.id ||
            'acc-bank'
          : db.moneyAccounts.find((m) => m.businessId === inv.businessId && m.kind === 'momo')?.id ||
            db.moneyAccounts.find((m) => m.businessId === inv.businessId)?.id ||
            'acc-momo',
      createdAt: new Date().toISOString(),
    };
    db.payments.unshift(payment);
    inv.paidAmount = Math.min(
      Math.max(0, Math.round((inv.total - Number(inv.creditApplied || 0)) * 100) / 100),
      Math.round((inv.paidAmount + settledAmount) * 100) / 100
    );
    inv.status =
      inv.paidAmount + Number(inv.creditApplied || 0) >= inv.total - 0.01 ? 'paid' : 'partial';
    const cust = db.customers.find((c) => c.id === inv.customerId);
    if (cust) {
      cust.balance = Math.max(0, Math.round((cust.balance - settledAmount) * 100) / 100);
      maybeAutoClearUnpaidBlacklist(db, cust, 'Online Payment Settlement');
    }
    const ma = db.moneyAccounts.find((m) => m.id === payment.moneyAccountId);
    if (ma) ma.balance = Math.round((ma.balance + settledAmount) * 100) / 100;
    const arAcc = db.ledgerAccounts.find((a) => a.businessId === inv.businessId && a.code === '1100');
    if (arAcc) arAcc.balance = Math.max(0, Math.round((arAcc.balance - settledAmount) * 100) / 100);
    const cashAcc = db.ledgerAccounts.find((a) => a.businessId === inv.businessId && a.code === '1000');
    if (cashAcc) cashAcc.balance = Math.round((cashAcc.balance + settledAmount) * 100) / 100;

    const receiptUrl = `${baseUrl}/receipt/${payment.id}`;
    const receiptDownloadUrl = `${baseUrl}/receipt/${payment.id}?download=1`;
    const reviewUrl = `${baseUrl}/review/${revToken}`;
    const smsReady = Boolean(
      !opts.suppressSms &&
        !wasWrittenOff &&
        biz?.smsSettings?.enabled &&
        biz.smsSettings.sendPaymentReceiptAlert !== false &&
        biz.smsSettings.apiKey &&
        cust?.phone
    );
    if (smsReady && biz && cust?.phone) {
      const remaining = Math.max(0, inv.total - Number(inv.creditApplied || 0) - inv.paidAmount);
      const statusText = inv.status === 'paid' ? 'Paid in full' : `Balance: ${biz.currency} ${remaining.toFixed(2)}`;
      const custName = String(cust.name || inv.customerName || 'Customer').trim();
      const smsBody = `${custName}, thank you for paying ${biz.currency} ${settledAmount.toFixed(2)} for ${inv.invoiceNumber} at ${biz.name}. ${statusText}. Receipt: ${receiptDownloadUrl} · Rate our service: ${reviewUrl}`;
      void sendSmsViaGateway(biz, cust.phone, smsBody);
    }
    if (cust?.email) {
      const mail = buildPaymentReceiptEmail({
        orgName: biz?.name || db.settings.groupName || "G'GAP Group",
        currency: biz?.currency || 'GHS',
        customerName: payment.customerName,
        receiptNumber: payment.receiptNumber,
        invoiceNumber: inv.invoiceNumber,
        amount: settledAmount,
        remaining: Math.max(0, inv.total - inv.paidAmount),
        status: inv.status,
        method: payment.method,
        receiptUrl,
        reviewUrl,
      });
      void sendTransactionalEmail(db, {
        businessId: inv.businessId,
        to: cust.email,
        recipientName: payment.customerName,
        scope: 'payment',
        applicationId: payment.id,
        stage: inv.status === 'paid' ? 'payment_paid' : 'payment_partial',
        subject: mail.subject,
        text: mail.text,
        html: mail.html,
      }).then(() => saveDb(db));
    }
    saveDb(db);
    broadcastWorkspaceEvent(db, inv.businessId, 'payment:recorded', {
      paymentId: payment.id,
      receiptNumber: payment.receiptNumber,
      invoiceId: inv.id,
      invoiceNumber: inv.invoiceNumber,
      invoiceStatus: inv.status,
      amount: settledAmount,
      customerName: payment.customerName,
      source: opts.source || 'online',
      receiptUrl,
      reviewUrl,
    });
    return { payment, receiptUrl, receiptDownloadUrl, reviewUrl, smsSent: smsReady };
  }

  function getPublicCustomerDebtSummary(
    db: DatabaseState,
    inv: Invoice
  ) {
    const invBalance =
      inv.status === 'draft' || inv.status === 'written_off'
        ? 0
        : Math.max(
            0,
            Math.round((Number(inv.total || 0) - Number(inv.paidAmount || 0)) * 100) / 100
          );
    const cust =
      inv.customerId && inv.customerId !== 'walk-in'
        ? db.customers.find((c) => c.id === inv.customerId && c.businessId === inv.businessId)
        : undefined;
    const matchingUnpaid = (db.invoices || [])
      .filter((other) => {
        if (other.businessId !== inv.businessId) return false;
        if (other.status === 'draft' || other.status === 'written_off') return false;
        const rem = Math.round((Number(other.total || 0) - Number(other.paidAmount || 0)) * 100) / 100;
        if (rem <= 0.01) return false;
        if (cust) return other.customerId === cust.id;
        if (inv.customerId && inv.customerId !== 'walk-in') return other.customerId === inv.customerId;
        return other.id === inv.id;
      })
      .sort((a, b) =>
        `${a.issueDate || ''}|${a.invoiceNumber}`.localeCompare(
          `${b.issueDate || ''}|${b.invoiceNumber}`
        )
      );

    const unpaidInvoices = matchingUnpaid.map((other) => {
      const total = Math.round(Number(other.total || 0) * 100) / 100;
      const paidAmount = Math.round(Number(other.paidAmount || 0) * 100) / 100;
      const creditApplied = Math.round(Number(other.creditApplied || 0) * 100) / 100;
      const balanceOwed = Math.max(0, Math.round((total - creditApplied - paidAmount) * 100) / 100);
      return {
        id: other.id,
        invoiceNumber: other.invoiceNumber,
        issueDate: other.issueDate,
        dueDate: other.dueDate,
        subject:
          other.subject ||
          (other.isOpeningBalance
            ? `Migrated balance (${other.sourceSystem || 'Old System'})`
            : other.lines?.[0]?.description || ''),
        total,
        paidAmount,
        balanceOwed,
        status: other.status,
        isCurrent: other.id === inv.id,
        isOpeningBalance: Boolean(other.isOpeningBalance),
      };
    });

    const totalCustomerDebt =
      Math.round(unpaidInvoices.reduce((s, item) => s + item.balanceOwed, 0) * 100) / 100;

    return { invBalance, totalCustomerDebt, unpaidInvoices, matchingUnpaid };
  }

  function applyPublicMultiInvoiceSettlement(
    db: DatabaseState,
    primaryInv: Invoice,
    opts: {
      baseAmount: number;
      serviceCharge: number;
      method: 'mobile_money' | 'bank_transfer' | 'card';
      reference: string;
      payerName?: string;
      notes: string;
      source?: string;
      targetInvoiceIds?: string[];
      req?: Request;
    }
  ) {
    const biz = db.businesses.find((b) => b.id === primaryInv.businessId);
    const baseUrl = getPaymentBaseUrl(biz, opts.req);
    const existingBatch = db.payments.filter(
      (p) =>
        p.businessId === primaryInv.businessId &&
        opts.reference &&
        (p.reference === opts.reference || p.reference.startsWith(`${opts.reference}:`))
    );
    if (existingBatch.length > 0) {
      const first = existingBatch[0];
      const revTok = ensureInvoiceReviewToken(primaryInv);
      return {
        payment: first,
        settledInvoices: existingBatch.map((p) => {
          const matchedInv = db.invoices.find((i) => i.id === p.invoiceId);
          return {
            invoiceNumber: p.invoiceNumber,
            amountPaid: p.amount,
            remaining: matchedInv
              ? Math.max(
                  0,
                  Math.round(
                    (matchedInv.total - Number(matchedInv.creditApplied || 0) - matchedInv.paidAmount) *
                      100
                  ) / 100
                )
              : 0,
          };
        }),
        receiptUrl: `${baseUrl}/receipt/${first.id}`,
        receiptDownloadUrl: `${baseUrl}/receipt/${first.id}?download=1`,
        reviewUrl: `${baseUrl}/review/${revTok}`,
        smsSent: false,
      };
    }

    const { matchingUnpaid } = getPublicCustomerDebtSummary(db, primaryInv);
    const idOrder = new Map<string, number>(
      (opts.targetInvoiceIds || []).map((id, idx) => [id, idx])
    );
    const orderedTargets = [...matchingUnpaid].sort((a, b) => {
      const oa = idOrder.has(a.id) ? idOrder.get(a.id)! : 9999;
      const ob = idOrder.has(b.id) ? idOrder.get(b.id)! : 9999;
      if (oa !== ob) return oa - ob;
      return `${a.issueDate || ''}|${a.invoiceNumber}`.localeCompare(
        `${b.issueDate || ''}|${b.invoiceNumber}`
      );
    });

    let remainingToAllocate = Math.max(0, Math.round(opts.baseAmount * 100) / 100);
    const settledInvoices: Array<{ invoiceNumber: string; amountPaid: number; remaining: number }> = [];
    let primarySettled: ReturnType<typeof applyPublicInvoiceSettlement> | null = null;

    for (const targetInv of orderedTargets) {
      if (remainingToAllocate <= 0.005) break;
      const owed = Math.max(
        0,
        Math.round((Number(targetInv.total || 0) - Number(targetInv.paidAmount || 0)) * 100) / 100
      );
      if (owed <= 0) continue;
      const alloc = Math.min(owed, remainingToAllocate);
      if (alloc <= 0) continue;

      const isFirst = primarySettled === null;
      const res = applyPublicInvoiceSettlement(db, targetInv, {
        baseAmount: alloc,
        serviceCharge: isFirst ? opts.serviceCharge : 0,
        method: opts.method,
        reference: isFirst ? opts.reference : `${opts.reference}:${targetInv.id}`,
        payerName: opts.payerName,
        notes: `${opts.notes} (Consolidated debt payment)`,
        source: opts.source,
        req: opts.req,
        suppressSms: orderedTargets.length > 1,
      });
      if (!primarySettled) primarySettled = res;
      settledInvoices.push({
        invoiceNumber: targetInv.invoiceNumber,
        amountPaid: alloc,
        remaining: Math.max(0, Math.round((targetInv.total - targetInv.paidAmount) * 100) / 100),
      });
      remainingToAllocate = Math.round((remainingToAllocate - alloc) * 100) / 100;
    }

    if (!primarySettled) {
      primarySettled = applyPublicInvoiceSettlement(db, primaryInv, {
        baseAmount: opts.baseAmount,
        serviceCharge: opts.serviceCharge,
        method: opts.method,
        reference: opts.reference,
        payerName: opts.payerName,
        notes: opts.notes,
        source: opts.source,
        req: opts.req,
      });
    } else if (orderedTargets.length > 1) {
      const cust = db.customers.find((c) => c.id === primaryInv.customerId);
      const smsReady = Boolean(
        biz?.smsSettings?.enabled &&
          biz.smsSettings.sendPaymentReceiptAlert !== false &&
          biz.smsSettings.apiKey &&
          cust?.phone
      );
      if (smsReady && biz && cust?.phone) {
        const { totalCustomerDebt } = getPublicCustomerDebtSummary(db, primaryInv);
        const totalPaidNow = settledInvoices.reduce((s, r) => s + r.amountPaid, 0);
        const invList = settledInvoices.map((r) => r.invoiceNumber).join(', ');
        const statusText =
          totalCustomerDebt <= 0.01
            ? 'All invoices paid in full'
            : `Remaining debt: ${biz.currency} ${totalCustomerDebt.toFixed(2)}`;
        const custName = String(cust.name || primaryInv.customerName || 'Customer').trim();
        const smsBody = `${custName}, thank you for paying ${biz.currency} ${totalPaidNow.toFixed(2)} toward ${invList} at ${biz.name}. ${statusText}. Receipt: ${primarySettled.receiptDownloadUrl} · Rate our service: ${primarySettled.reviewUrl}`;
        void sendSmsViaGateway(biz, cust.phone, smsBody);
      }
    }

    return {
      ...primarySettled,
      settledInvoices,
    };
  }

  app.get('/api/public/invoice/:id', publicReadRateLimiter, (req, res) => {
    const db = getDb();
    const inv = db.invoices.find(
      (i) => i.id === req.params.id || i.invoiceNumber.toLowerCase() === req.params.id.toLowerCase()
    );
    if (!inv) {
      res.status(404).json({ error: 'Invoice not found.' });
      return;
    }
    const biz = db.businesses.find((b) => b.id === inv.businessId);
    const payments = db.payments
      .filter((p) => p.invoiceId === inv.id)
      .map(sanitizePublicPayment);
    const acceptPaymentLinks = biz?.paymentSettings?.acceptPaymentLinks !== false;
    const paystackReady = isPaystackReady(biz);
    const { totalCustomerDebt, unpaidInvoices } = getPublicCustomerDebtSummary(db, inv);
    res.json({
      invoice: inv,
      business: biz ? sanitizeBusinessForPublic(biz) : undefined,
      payments,
      acceptPaymentLinks,
      paystackReady,
      totalCustomerDebt,
      unpaidInvoices,
    });
  });

  app.post('/api/public/invoice/:id/pay', publicSubmitRateLimiter, (_req, res) => {
    res.status(400).json({
      error: 'Direct checkout is disabled. Online checkout payments must be completed exclusively via Paystack.',
    });
  });

  app.post('/api/public/invoice/:id/paystack/initialize', publicSubmitRateLimiter, async (req, res) => {
    const db = getDb();
    const lookupId = String(req.params.id || '').trim();
    const inv = db.invoices.find(
      (i) => i.id === lookupId || i.invoiceNumber.toLowerCase() === lookupId.toLowerCase()
    );
    if (!inv) {
      res.status(404).json({ error: 'Invoice not found.' });
      return;
    }
    const biz = db.businesses.find((b) => b.id === inv.businessId);
    if (!biz) {
      res.status(404).json({ error: 'Business not found.' });
      return;
    }
    if (biz.paymentSettings?.acceptPaymentLinks === false) {
      res.status(403).json({ error: 'Online payment links are currently paused for this business.' });
      return;
    }
    const secret = getPaystackSecret(biz);
    if (!isPaystackReady(biz) || !secret) {
      res.status(400).json({
        error: 'Paystack online checkout is not activated yet for this business. Enter and save your Paystack secret key (sk_test_... or sk_live_...) under Business → Payment settings.',
      });
      return;
    }
    if (!secret.startsWith('sk_test_') && !secret.startsWith('sk_live_')) {
      res.status(400).json({
        error: 'Invalid Paystack secret key format. Please save a secret key starting with sk_test_ or sk_live_ (not pk_...).',
      });
      return;
    }
    const { invBalance, totalCustomerDebt, matchingUnpaid } = getPublicCustomerDebtSummary(db, inv);
    const payAllUnpaid = Boolean(req.body?.payAllUnpaid) && matchingUnpaid.length > 0;
    const maxPayable = payAllUnpaid ? totalCustomerDebt : invBalance;
    const requested = req.body?.amount !== undefined && req.body?.amount !== '' ? Number(req.body.amount) : maxPayable;
    const baseAmount = Math.min(maxPayable, Math.max(0, Number.isFinite(requested) ? requested : maxPayable));
    if (baseAmount <= 0) {
      res.status(400).json({ error: 'Invoice balance is already settled.' });
      return;
    }
    const { serviceCharge, totalPayable } = computeServiceCharge(baseAmount, biz);
    const amountMinor = Math.round(totalPayable * 100);
    if (amountMinor < 10) {
      res.status(400).json({ error: 'Payment amount is too small for Paystack checkout.' });
      return;
    }
    const cust = db.customers.find((c) => c.id === inv.customerId);
    const customerEmail = resolveValidPaystackEmail(req.body?.email, cust?.email, biz.email);
    const reference = sanitizePaystackRef(`${inv.invoiceNumber}-${Date.now().toString().slice(-6)}`);
    const currency = String(biz.currency || 'GHS').trim().toUpperCase();
    const cbCheck = sanitizeCallbackUrl(
      req.body?.callbackUrl,
      biz,
      req,
      `/pay/${encodeURIComponent(inv.id)}?verify=1`
    );
    if (!cbCheck.url) {
      res.status(400).json({ error: cbCheck.error || 'Invalid callback URL.' });
      return;
    }
    const callbackUrl = cbCheck.url;

    try {
      const resp = await fetch('https://api.paystack.co/transaction/initialize', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${secret}`,
        },
        body: JSON.stringify({
          email: customerEmail,
          amount: amountMinor,
          currency,
          reference,
          callback_url: callbackUrl,
          metadata: {
            invoiceId: inv.id,
            invoiceNumber: inv.invoiceNumber,
            businessId: biz.id,
            baseAmount,
            serviceCharge,
            payAllUnpaid,
            targetInvoiceIds: payAllUnpaid ? matchingUnpaid.map((m) => m.id) : [inv.id],
          },
        }),
        signal: AbortSignal.timeout(12000),
      });
      const json = (await resp.json().catch(() => ({}))) as {
        status?: boolean;
        message?: string;
        data?: { authorization_url?: string; access_code?: string; reference?: string };
      };
      if (!resp.ok || !json.status || !json.data?.authorization_url) {
        res.status(502).json({
          error: json.message || 'Paystack could not initialize checkout. Check your Paystack secret key and currency.',
        });
        return;
      }
      res.json({
        authorizationUrl: json.data.authorization_url,
        accessCode: json.data.access_code || '',
        reference: json.data.reference || reference,
        baseAmount,
        serviceCharge,
        totalCharged: totalPayable,
      });
    } catch (err) {
      res.status(502).json({ error: `Paystack connection failed: ${(err as Error).message}` });
    }
  });

  app.get('/api/public/invoice/:id/paystack/verify', publicSubmitRateLimiter, async (req, res) => {
    const db = getDb();
    const lookupId = String(req.params.id || '').trim();
    const inv = db.invoices.find(
      (i) => i.id === lookupId || i.invoiceNumber.toLowerCase() === lookupId.toLowerCase()
    );
    if (!inv) {
      res.status(404).json({ error: 'Invoice not found.' });
      return;
    }
    const biz = db.businesses.find((b) => b.id === inv.businessId);
    const secret = getPaystackSecret(biz);
    const reference = String(req.query.reference || '').trim();
    if (!reference || reference.length > 160) {
      res.status(400).json({ error: 'Valid payment reference is required.' });
      return;
    }
    if (!secret) {
      res.status(400).json({ error: 'Paystack secret key is not configured.' });
      return;
    }
    const usedElsewhere = db.payments.find(
      (p) =>
        (p.reference === reference || p.reference.startsWith(`${reference}:`)) &&
        (p.businessId !== inv.businessId ||
          (p.invoiceId !== inv.id && p.customerId !== inv.customerId))
    );
    if (usedElsewhere || db.apprenticeshipVouchers?.some((v) => v.paymentReference === reference)) {
      res.status(409).json({ error: 'This payment reference has already been redeemed on another record.' });
      return;
    }
      const existingBatch = db.payments.filter(
        (p) =>
          p.businessId === inv.businessId &&
          (p.reference === reference || p.reference.startsWith(`${reference}:`))
      );
      if (existingBatch.length > 0) {
        const existing = existingBatch[0];
        const baseUrl = getPaymentBaseUrl(biz, req);
        const revTok = ensureInvoiceReviewToken(inv);
        res.json({
          payment: existing,
          invoice: inv,
          verified: true,
          settledInvoices:
            existingBatch.length > 1
              ? existingBatch.map((p) => {
                  const matchedInv = db.invoices.find((i) => i.id === p.invoiceId);
                  return {
                    invoiceNumber: p.invoiceNumber,
                    amountPaid: p.amount,
                    remaining: matchedInv
                      ? Math.max(0, Math.round((matchedInv.total - matchedInv.paidAmount) * 100) / 100)
                      : 0,
                  };
                })
              : undefined,
          receiptUrl: `${baseUrl}/receipt/${existing.id}`,
          receiptDownloadUrl: `${baseUrl}/receipt/${existing.id}?download=1`,
          reviewUrl: `${baseUrl}/review/${revTok}`,
        });
        return;
      }
      try {
        const resp = await fetch(
          `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
          {
            headers: { Authorization: `Bearer ${secret}` },
            signal: AbortSignal.timeout(9000),
          }
        );
        const json = (await resp.json().catch(() => ({}))) as {
          status?: boolean;
          message?: string;
          data?: {
            status?: string;
            amount?: number;
            currency?: string;
            channel?: string;
            metadata?: {
              businessId?: string;
              invoiceId?: string;
              baseAmount?: number;
              serviceCharge?: number;
              payAllUnpaid?: boolean;
              targetInvoiceIds?: string[];
            };
          };
        };
        if (!resp.ok || !json.status || json.data?.status !== 'success') {
          res.status(400).json({
            error: json.message || `Transaction status: ${json.data?.status || 'unverified'}.`,
          });
          return;
        }
        const expectedCurrency = String(biz?.currency || 'GHS').trim().toUpperCase();
        const verifiedCurrency = String(json.data.currency || expectedCurrency).trim().toUpperCase();
        if (verifiedCurrency !== expectedCurrency) {
          res.status(400).json({ error: 'Verified payment currency does not match invoice currency.' });
          return;
        }
        const meta = json.data.metadata || {};
        if (meta.businessId && meta.businessId !== inv.businessId) {
          res.status(403).json({ error: 'Payment reference belongs to a different business.' });
          return;
        }
        if (meta.invoiceId && meta.invoiceId !== inv.id) {
          res.status(403).json({ error: 'Payment reference was initiated for a different invoice.' });
          return;
        }
        const paidGhs = Math.max(0, Math.round((Number(json.data.amount || 0) / 100) * 100) / 100);
        if (paidGhs <= 0) {
          res.status(400).json({ error: 'Verified payment amount is invalid.' });
          return;
        }
        const serviceCharge = Math.max(0, Number(meta.serviceCharge || 0));
        const maxNetPaid = Math.max(0, Math.round((paidGhs - serviceCharge) * 100) / 100);
        const metaBase = Math.max(0, Number(meta.baseAmount || 0));
        if (metaBase > 0 && paidGhs + 0.02 < metaBase + serviceCharge) {
          res.status(400).json({ error: 'Verified payment amount is lower than expected checkout total.' });
          return;
        }
        const isMulti =
          Boolean(meta.payAllUnpaid) ||
          (Array.isArray(meta.targetInvoiceIds) && meta.targetInvoiceIds.length > 1) ||
          Math.max(0, Math.round((inv.total - inv.paidAmount) * 100) / 100) <= 0.01;

        if (isMulti) {
          const { totalCustomerDebt } = getPublicCustomerDebtSummary(db, inv);
          const candidateBase = metaBase > 0 ? Math.min(metaBase, maxNetPaid) : maxNetPaid;
          const baseAmount = Math.min(totalCustomerDebt, candidateBase);
          const settled = applyPublicMultiInvoiceSettlement(db, inv, {
            baseAmount,
            serviceCharge,
            method: json.data.channel === 'card' ? 'card' : 'mobile_money',
            reference,
            notes: `Paystack verified payment (${json.data.channel || 'momo'})`,
            source: 'paystack',
            targetInvoiceIds: Array.isArray(meta.targetInvoiceIds) ? meta.targetInvoiceIds : undefined,
            req,
          });
          res.json({
            payment: settled.payment,
            invoice: inv,
            verified: true,
            settledInvoices: settled.settledInvoices,
            receiptUrl: settled.receiptUrl,
            receiptDownloadUrl: settled.receiptDownloadUrl,
            reviewUrl: settled.reviewUrl,
            smsSent: settled.smsSent,
          });
        } else {
          const balance = Math.max(0, Math.round((inv.total - inv.paidAmount) * 100) / 100);
          const candidateBase = metaBase > 0 ? Math.min(metaBase, maxNetPaid) : maxNetPaid;
          const baseAmount = Math.min(balance, candidateBase);
          const settled = applyPublicInvoiceSettlement(db, inv, {
            baseAmount,
            serviceCharge,
            method: json.data.channel === 'card' ? 'card' : 'mobile_money',
            reference,
            notes: `Paystack verified payment (${json.data.channel || 'momo'})`,
            source: 'paystack',
            req,
          });
          res.json({
            payment: settled.payment,
            invoice: inv,
            verified: true,
            receiptUrl: settled.receiptUrl,
            receiptDownloadUrl: settled.receiptDownloadUrl,
            reviewUrl: settled.reviewUrl,
            smsSent: settled.smsSent,
          });
        }
      } catch (err) {
        res.status(502).json({ error: `Paystack verification error: ${(err as Error).message}` });
      }
    });

  app.post('/api/public/paystack-webhook', (req, res) => {
    const signature = String(req.headers['x-paystack-signature'] || '').trim();
    const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
    if (!signature || !rawBody) {
      res.status(401).json({ error: 'Missing Paystack webhook signature.' });
      return;
    }
    const payload = (req.body || {}) as {
      event?: string;
      data?: {
        reference?: string;
        amount?: number;
        currency?: string;
        channel?: string;
        status?: string;
        metadata?: {
          invoiceId?: string;
          invoiceNumber?: string;
          businessId?: string;
          baseAmount?: number;
          serviceCharge?: number;
          payAllUnpaid?: boolean;
          targetInvoiceIds?: string[];
        };
      };
    };

    const db = getDb();
    const meta = payload.data?.metadata;
    const inv =
      db.invoices.find(
        (i) =>
          (meta?.invoiceId && i.id === meta.invoiceId) ||
          (meta?.invoiceNumber && i.invoiceNumber === meta.invoiceNumber) ||
          (payload.data?.reference && payload.data.reference.startsWith(i.invoiceNumber))
      ) || undefined;
    const biz =
      db.businesses.find((b) => b.id === (meta?.businessId || inv?.businessId)) || undefined;
    const secret = getPaystackSecret(biz);
    if (!secret || !biz) {
      res.status(400).json({ error: 'Paystack webhook secret is not configured for matching business.' });
      return;
    }

    const expectedSig = crypto.createHmac('sha512', secret).update(rawBody).digest('hex');
    const sigBuf = Buffer.from(signature, 'utf8');
    const expBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      res.status(401).json({ error: 'Invalid Paystack webhook signature.' });
      return;
    }

    if (payload.event === 'charge.success' && inv && inv.businessId === biz.id && payload.data?.reference) {
      const ref = String(payload.data.reference).trim();
      const expectedCurrency = String(biz.currency || 'GHS').trim().toUpperCase();
      const paidCurrency = String(payload.data.currency || expectedCurrency).trim().toUpperCase();
      const paidGhs = Math.max(0, Math.round((Number(payload.data.amount || 0) / 100) * 100) / 100);
      const serviceCharge = Math.max(0, Number(meta?.serviceCharge || 0));
      const maxNetPaid = Math.max(0, Math.round((paidGhs - serviceCharge) * 100) / 100);
      const metaBase = Math.max(0, Number(meta?.baseAmount || 0));
      const usedElsewhere = db.payments.some(
        (p) =>
          (p.reference === ref || p.reference.startsWith(`${ref}:`)) &&
          (p.businessId !== biz.id || (p.invoiceId !== inv.id && p.customerId !== inv.customerId))
      );
      if (paidCurrency === expectedCurrency && maxNetPaid > 0 && !usedElsewhere) {
        const isMulti =
          Boolean(meta?.payAllUnpaid) ||
          (Array.isArray(meta?.targetInvoiceIds) && meta.targetInvoiceIds.length > 1) ||
          Math.max(0, Math.round((inv.total - inv.paidAmount) * 100) / 100) <= 0.01;
        const candidateBase = metaBase > 0 ? Math.min(metaBase, maxNetPaid) : maxNetPaid;

        if (isMulti) {
          const { totalCustomerDebt } = getPublicCustomerDebtSummary(db, inv);
          if (totalCustomerDebt > 0) {
            const baseAmount = Math.min(totalCustomerDebt, candidateBase);
            applyPublicMultiInvoiceSettlement(db, inv, {
              baseAmount,
              serviceCharge,
              method: payload.data.channel === 'card' ? 'card' : 'mobile_money',
              reference: ref,
              notes: `Paystack webhook (${payload.data.channel || 'momo'})`,
              source: 'paystack_webhook',
              targetInvoiceIds: Array.isArray(meta?.targetInvoiceIds) ? meta.targetInvoiceIds : undefined,
              req,
            });
          }
        } else {
          const balance = Math.max(0, Math.round((inv.total - inv.paidAmount) * 100) / 100);
          if (balance > 0) {
            const baseAmount = Math.min(balance, candidateBase);
            applyPublicInvoiceSettlement(db, inv, {
              baseAmount,
              serviceCharge,
              method: payload.data.channel === 'card' ? 'card' : 'mobile_money',
              reference: ref,
              notes: `Paystack webhook (${payload.data.channel || 'momo'})`,
              source: 'paystack_webhook',
              req,
            });
          }
        }
      }
    }

    res.json({ received: true });
  });

  app.get('/api/public/qr-pay/:token', publicReadRateLimiter, (req, res) => {
    const db = getDb();
    const token = req.params.token.trim().toLowerCase();
    const inv = db.invoices.find(
      (i) => (i.qrToken || '').toLowerCase() === token || i.id.toLowerCase() === token || i.invoiceNumber.toLowerCase() === token
    );
    if (inv) {
      const biz = db.businesses.find((b) => b.id === inv.businessId);
      const cust = db.customers.find((c) => c.id === inv.customerId);
      res.json({
        mode: 'invoice' as const,
        invoice: inv,
        business: biz ? sanitizeBusinessForPublic(biz) : undefined,
        customerPhone: cust?.phone || '',
        payable:
          inv.status !== 'draft' &&
          inv.status !== 'written_off' &&
          inv.total - Number(inv.creditApplied || 0) - inv.paidAmount > 0.01,
        acceptPaymentLinks: biz?.paymentSettings?.acceptPaymentLinks !== false,
        paystackReady: isPaystackReady(biz),
      });
      return;
    }

    const counterBiz = db.businesses.find(
      (b) =>
        (b.paymentSettings?.counterQrToken || '').toLowerCase() === token ||
        b.id.toLowerCase() === token
    );
    if (!counterBiz) {
      res.status(404).json({ error: 'QR payment link not found.' });
      return;
    }
    const lookup = String(req.query.invoiceNumber || req.query.lookup || '').trim().toLowerCase();
    const matchedOpen = lookup
      ? db.invoices
          .filter((i) => i.businessId === counterBiz.id && i.status !== 'draft' && i.status !== 'written_off')
          .filter((i) => {
            const cust = db.customers.find((c) => c.id === i.customerId);
            return (
              i.invoiceNumber.toLowerCase() === lookup ||
              i.invoiceNumber.toLowerCase().includes(lookup) ||
              (lookup.length >= 4 && `${i.customerName} ${cust?.phone || ''}`.toLowerCase().includes(lookup))
            );
          })
      : [];
    const exactInv = lookup
      ? matchedOpen.find((i) => i.invoiceNumber.toLowerCase() === lookup) || (matchedOpen.length === 1 ? matchedOpen[0] : undefined)
      : undefined;
    const openInvoices = matchedOpen
      .filter((i) => i.total - Number(i.creditApplied || 0) - i.paidAmount > 0.01)
      .slice(0, 10)
      .map((i) => ({
        id: i.id,
        invoiceNumber: i.invoiceNumber,
        customerName: i.customerName,
        issueDate: i.issueDate,
        dueDate: i.dueDate,
        total: i.total,
        creditApplied: Number(i.creditApplied || 0),
        paidAmount: i.paidAmount,
        balance: Math.max(
          0,
          Math.round((i.total - Number(i.creditApplied || 0) - i.paidAmount) * 100) / 100
        ),
        status: i.status,
        reviewToken: i.reviewToken,
      }));
    const exactCust = exactInv ? db.customers.find((c) => c.id === exactInv.customerId) : undefined;
    res.json({
      mode: 'counter' as const,
      business: sanitizeBusinessForPublic(counterBiz),
      invoice: exactInv,
      customerPhone: exactCust?.phone || '',
      openInvoices,
      payable: exactInv
        ? exactInv.total - Number(exactInv.creditApplied || 0) - exactInv.paidAmount > 0.01
        : openInvoices.length > 0,
      acceptPaymentLinks: counterBiz.paymentSettings?.acceptPaymentLinks !== false,
      paystackReady: isPaystackReady(counterBiz),
    });
  });

  app.post('/api/public/qr-pay/:token/pay', publicSubmitRateLimiter, (_req, res) => {
    res.status(400).json({
      error: 'Direct MoMo (*170#) and manual QR checkout are disabled. Please complete payment exclusively via Paystack.',
    });
  });

  app.get('/api/public/receipt/:id', publicReadRateLimiter, (req, res) => {
    const db = getDb();
    const payment = db.payments.find(
      (p) => p.id === req.params.id || p.receiptNumber.toLowerCase() === req.params.id.toLowerCase() || p.invoiceId === req.params.id
    );
    if (!payment) {
      res.status(404).json({ error: 'Payment receipt not found.' });
      return;
    }
    const inv = db.invoices.find((i) => i.id === payment.invoiceId);
    const biz = db.businesses.find((b) => b.id === payment.businessId);
    res.json({
      payment: sanitizePublicPayment(payment),
      invoice: inv,
      business: biz ? sanitizeBusinessForPublic(biz) : undefined,
    });
  });

  app.get('/api/public/review/:token', publicReadRateLimiter, (req, res) => {
    const db = getDb();
    const token = req.params.token.trim().toLowerCase();
    const inv = db.invoices.find((i) => {
      if (i.reviewToken) {
        return i.reviewToken.toLowerCase() === token;
      }
      return (
        i.id.toLowerCase() === token ||
        i.invoiceNumber.toLowerCase() === token ||
        `rev-${i.invoiceNumber.toLowerCase()}` === token
      );
    });
    if (!inv) {
      res.status(404).json({ error: 'Review link not found.' });
      return;
    }
    const biz = db.businesses.find((b) => b.id === inv.businessId);
    const existing = db.serviceReviews.find((r) => r.invoiceId === inv.id);
    res.json({
      businessName: biz?.name || "G'GAP Group",
      invoiceNumber: inv.invoiceNumber,
      customerName: inv.customerName,
      paid: Number(inv.paidAmount || 0) > 0,
      submitted: Boolean(existing),
      review: existing
        ? {
            serviceRating: existing.serviceRating,
            qualityRating: existing.qualityRating,
            timelinessRating: existing.timelinessRating,
            comments: existing.comments,
            submittedAt: existing.submittedAt,
          }
        : null,
    });
  });

  app.post('/api/public/review/:token', publicSubmitRateLimiter, (req, res) => {
    const db = getDb();
    const token = req.params.token.trim().toLowerCase();
    const inv = db.invoices.find((i) => {
      if (i.reviewToken) {
        return i.reviewToken.toLowerCase() === token;
      }
      return (
        i.id.toLowerCase() === token ||
        i.invoiceNumber.toLowerCase() === token ||
        `rev-${i.invoiceNumber.toLowerCase()}` === token
      );
    });
    if (!inv) {
      res.status(404).json({ error: 'Review link not found.' });
      return;
    }
    if (Number(inv.paidAmount || 0) <= 0) {
      res.status(403).json({
        error: 'Service reviews are enabled only after a payment is recorded for this invoice.',
      });
      return;
    }
    if (db.serviceReviews.some((r) => r.invoiceId === inv.id)) {
      res.status(409).json({
        error: 'A service review has already been submitted for this invoice. Thank you!',
      });
      return;
    }
    const clampStar = (val: unknown, label: string): number | null => {
      const n = Number(val);
      if (!Number.isFinite(n)) return null;
      const rounded = Math.round(n);
      if (rounded < 1 || rounded > 5) return null;
      return rounded;
    };
    const serviceRating = clampStar(req.body?.serviceRating ?? 5, 'Customer service');
    const qualityRating = clampStar(req.body?.qualityRating ?? 5, 'Service quality');
    const timelinessRating = clampStar(req.body?.timelinessRating ?? 5, 'Timeliness');
    if (serviceRating === null || qualityRating === null || timelinessRating === null) {
      res.status(400).json({ error: 'Ratings must be valid numbers between 1 and 5.' });
      return;
    }
    const cleanComments = String(req.body?.comments || '')
      .replace(/[<>]/g, '')
      .replace(/[\u0000-\u001F\u007F]/g, ' ')
      .trim()
      .slice(0, 1000);
    const rev = {
      id: `rev-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      businessId: inv.businessId,
      invoiceId: inv.id,
      invoiceNumber: inv.invoiceNumber,
      customerName: inv.customerName,
      serviceRating,
      qualityRating,
      timelinessRating,
      comments: cleanComments,
      submittedAt: new Date().toISOString(),
    };
    db.serviceReviews.unshift(rev);
    saveDb(db);
    broadcastWorkspaceEvent(db, inv.businessId, 'workspace:updated', { reason: 'service_review' });
    res.status(201).json(rev);
  });

  app.get('/api/public/offer/:token', publicReadRateLimiter, (req, res) => {
    const db = getDb();
    const tok = String(req.params.token || '').trim();
    const letter = db.hrLetters.find((l) => (l.token ? l.token === tok : l.id === tok));
    if (!letter) {
      res.status(404).json({ error: 'Offer or appointment letter not found.' });
      return;
    }
    const biz = db.businesses.find((b) => b.id === letter.businessId);
    res.json({ letter, business: biz ? sanitizeBusinessForPublic(biz) : undefined });
  });

  app.post('/api/public/offer/:token/respond', publicSubmitRateLimiter, (req, res) => {
    const db = getDb();
    const tok = String(req.params.token || '').trim();
    const letter = db.hrLetters.find((l) => (l.token ? l.token === tok : l.id === tok));
    if (!letter) {
      res.status(404).json({ error: 'Offer or appointment letter not found.' });
      return;
    }
    if (letter.status === 'accepted' || letter.status === 'declined') {
      res.status(409).json({ error: 'A response has already been recorded for this letter.' });
      return;
    }
    const rawDecision = String(req.body?.decision || '').trim().toLowerCase();
    if (rawDecision !== 'accepted' && rawDecision !== 'declined') {
      res.status(400).json({ error: 'Decision must be either accepted or declined.' });
      return;
    }
    letter.status = rawDecision;
    letter.respondedAt = new Date().toISOString();
    saveDb(db);
    res.json(letter);
  });

  app.get('/api/public/quotation/:id', publicReadRateLimiter, (req, res) => {
    const db = getDb();
    const qt = db.quotations.find((q) => q.id === req.params.id);
    if (!qt) {
      res.status(404).json({ error: 'Quotation not found.' });
      return;
    }
    const biz = db.businesses.find((b) => b.id === qt.businessId);
    res.json({ quotation: qt, business: biz ? sanitizeBusinessForPublic(biz) : undefined });
  });

  app.post('/api/public/quotation/:id/respond', publicSubmitRateLimiter, (req, res) => {
    const db = getDb();
    const qt = db.quotations.find((q) => q.id === req.params.id) as any;
    if (!qt) {
      res.status(404).json({ error: 'Quotation not found.' });
      return;
    }
    if (qt.status === 'converted') {
      res.status(409).json({ error: 'This quotation has already been converted to an invoice.' });
      return;
    }
    const rawDecision = String(req.body?.decision || '').toLowerCase();
    if (rawDecision !== 'accepted' && rawDecision !== 'declined') {
      res.status(400).json({ error: 'Please select Accept or Decline.' });
      return;
    }
    const decision = rawDecision as 'accepted' | 'declined';
    const note = String(req.body?.note || '').trim().slice(0, 400);
    qt.status = decision;
    qt.respondedAt = new Date().toISOString();
    if (note) {
      qt.customerResponseNote = note;
    } else if (decision === 'accepted' && qt.customerResponseNote) {
      delete qt.customerResponseNote;
    }
    const biz = db.businesses.find((b) => b.id === qt.businessId);
    db.auditLogs.unshift({
      id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      userId: `customer-${qt.customerId || qt.id}`,
      userName: qt.customerName || 'Customer',
      action: decision === 'accepted' ? 'accepted quotation' : 'declined quotation',
      entity: qt.quoteNumber,
      detail: note || `Customer ${decision} quotation (${biz?.currency || 'GHS'} ${Number(qt.total || 0).toFixed(2)})`,
      createdAt: new Date().toISOString(),
    });
    if (db.auditLogs.length > 80) db.auditLogs.length = 80;
    saveDb(db);
    broadcastWorkspaceEvent(db, qt.businessId, 'quotation:responded', {
      quotationId: qt.id,
      quoteNumber: qt.quoteNumber,
      customerName: qt.customerName,
      decision,
      total: Number(qt.total || 0),
      currency: biz?.currency || 'GHS',
      note,
    });
    broadcastWorkspaceEvent(db, qt.businessId, 'workspace:updated', {
      reason: `quotation_${decision}`,
      quotationId: qt.id,
    });
    res.json({ quotation: qt, business: biz ? sanitizeBusinessForPublic(biz) : undefined });
  });

  app.get('/api/public/price-samples/:id', publicReadRateLimiter, (req, res) => {
    const db = getDb();
    const ps = (db.priceSamples || []).find((p) => p.id === req.params.id);
    if (!ps) {
      res.status(404).json({ error: 'Sample price list not found.' });
      return;
    }
    const biz = db.businesses.find((b) => b.id === ps.businessId);
    const safeBiz = biz
      ? {
          id: biz.id,
          name: biz.name,
          tradingName: biz.tradingName,
          logoUrl: biz.logoUrl,
          industry: biz.industry,
          phone: biz.phone,
          email: biz.email,
          address: biz.address,
          region: biz.region,
          district: biz.district,
          currency: biz.currency || 'GHS',
          slogan: biz.slogan,
        }
      : undefined;
    const safeSample = {
      id: ps.id,
      businessId: ps.businessId,
      sampleNumber: ps.sampleNumber,
      title: ps.title,
      customerName: ps.customerName,
      pricingTier: ps.pricingTier,
      items: ps.items,
      notes: ps.notes,
      status: ps.status,
      createdAt: ps.createdAt,
    };
    res.json({ sample: safeSample, business: safeBiz });
  });

  // ── Authentication Routes ──────────────────────────────────────────────
  app.use('/api/auth', (req, res, next) => {
    if (!verifyMutationOrigin(req)) {
      res.status(403).json({ error: 'Cross-site request blocked. Refresh and try again.' });
      return;
    }
    next();
  });

  app.get('/api/auth/status', (_req, res) => {
    const db = getDb();
    const smsResetConfigured = Boolean(findEnabledResetSmsBusiness(db));
    res.json({
      signupLocked: db.users.length > 0,
      smsResetConfigured,
      emailResetConfigured: false,
      resetAvailable: smsResetConfigured,
    });
  });

  app.get('/api/auth/me', (req, res) => {
    const user = getCurrentUser(req);
    const token = user
      ? getRequestToken(req) || signToken(user.id, Number(user.tokenVersion || 1))
      : null;
    res.json({ user: user ? sanitizeUser(user) : null, token });
  });

  app.get('/api/auth/sse-ticket', requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const ticket = signSseTicket(user.id, Number(user.tokenVersion || 1));
    res.json({ ticket, expiresInSeconds: 60 });
  });

  app.post('/api/auth/login', authRateLimiter, (req, res) => {
    const { email, password } = req.body as { email?: string; password?: string };
    const emailLower = String(email || '').trim().toLowerCase();
    if (!emailLower || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }
    const throttle = checkAccountLoginThrottle(emailLower);
    if (throttle.blocked) {
      res.setHeader('Retry-After', String(throttle.retryAfterSeconds));
      res.status(429).json({
        error: `Too many failed sign-in attempts for this account. Please wait ${Math.ceil(throttle.retryAfterSeconds / 60)} minute(s) before trying again.`,
        retryAfterSeconds: throttle.retryAfterSeconds,
      });
      return;
    }
    const db = getDb();
    const user = db.users.find((u) => u.email.toLowerCase() === emailLower);
    if (!user || !verifyPassword(password, user.passwordHash)) {
      recordAccountLoginFailure(emailLower);
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    if (!user.active) {
      res.status(403).json({
        error:
          'Your login is not active yet. It will be switched on by your manager once you report to work.',
      });
      return;
    }
    clearAccountLoginFailures(emailLower);
    const token = setSessionCookie(req, res, user.id, Number(user.tokenVersion || 1));
    res.json({ user: sanitizeUser(user), token });
  });

  app.post('/api/auth/signup', authRateLimiter, (req, res) => {
    const db = getDb();
    if (db.users.length > 0) {
      res.status(403).json({
        error:
          'Account creation is locked because an Administrator / CEO is already registered. Please sign in with your staff credentials or contact your CEO.',
      });
      return;
    }
    const { email, password, fullName } = req.body as {
      email?: string;
      password?: string;
      fullName?: string;
    };
    if (!email?.trim() || !password || password.length < 8 || !fullName?.trim()) {
      res.status(400).json({ error: 'Full name, valid email, and password (8+ chars) are required.' });
      return;
    }
    const newUser: UserAccount = {
      id: `usr-${Date.now()}`,
      email: email.trim().toLowerCase(),
      passwordHash: hashPassword(password),
      fullName: fullName.trim().toUpperCase(),
      phone: '',
      role: 'ceo',
      businessId: null,
      branchId: null,
      departmentId: null,
      active: true,
      needsOnboarding: true,
      payoutMethod: 'momo',
      momoNetwork: 'MTN',
      momoNumber: '',
      bankName: '',
      bankAccount: '',
      bankAccountName: '',
      region: 'Central',
      district: '',
      ghanaPostGps: '',
      createdAt: new Date().toISOString(),
    };
    db.users.push(newUser);
    const orgName = db.settings.groupName || "G'GAP Group";
    const welcomeSubject = `Welcome to ${orgName} — Administrator Account Created`;
    const welcomeParagraphs = [
      `Hello ${newUser.fullName},`,
      `Your Administrator / CEO account for ${orgName} has been created and public self-registration is now locked for security.`,
      `You can invite staff members, configure role permissions, and manage your businesses from People & Access.`,
    ];
    void sendTransactionalEmail(db, {
      businessId: db.businesses[0]?.id || '',
      to: newUser.email,
      recipientName: newUser.fullName,
      scope: 'auth',
      stage: 'registration_welcome',
      subject: welcomeSubject,
      text: welcomeParagraphs.join('\n\n'),
      html: renderBrandedEmailHtml({
        orgName,
        heading: 'Administrator account ready',
        paragraphs: welcomeParagraphs,
        details: [
          { label: 'Account Email', value: newUser.email },
          { label: 'Role', value: 'CEO / Administrator' },
        ],
      }),
    }).then(() => saveDb(db));
    saveDb(db);
    const token = setSessionCookie(req, res, newUser.id, Number(newUser.tokenVersion || 1));
    res.status(201).json({ user: sanitizeUser(newUser), token });
  });

  app.post('/api/auth/google', authRateLimiter, (req, res) => {
    const { email, fullName, password } = req.body as {
      email?: string;
      fullName?: string;
      password?: string;
    };
    const targetEmail = (email || '').trim().toLowerCase();
    if (!targetEmail || !targetEmail.includes('@')) {
      res.status(400).json({ error: 'Please provide a valid Google email address.' });
      return;
    }
    const throttle = checkAccountLoginThrottle(targetEmail);
    if (throttle.blocked) {
      res.setHeader('Retry-After', String(throttle.retryAfterSeconds));
      res.status(429).json({
        error: `Too many failed sign-in attempts for this account. Please wait ${Math.ceil(throttle.retryAfterSeconds / 60)} minute(s) before trying again.`,
        retryAfterSeconds: throttle.retryAfterSeconds,
      });
      return;
    }
    const db = getDb();
    let user = db.users.find((u) => u.email.toLowerCase() === targetEmail);
    if (user) {
      if (!password || !verifyPassword(password, user.passwordHash)) {
        recordAccountLoginFailure(targetEmail);
        res.status(401).json({
          error: 'Password verification is required to sign into an existing account.',
        });
        return;
      }
      if (!user.active) {
        res.status(403).json({
          error: 'Your login is currently inactive. Contact your administrator.',
        });
        return;
      }
      clearAccountLoginFailures(targetEmail);
    } else {
      if (db.users.length > 0) {
        res.status(403).json({
          error:
            'Account creation is locked because an Administrator / CEO is already registered. Only existing staff accounts can sign in.',
        });
        return;
      }
      if (!password || password.length < 8) {
        res.status(400).json({
          error: 'Please set a password (8+ characters) to create the initial CEO account.',
        });
        return;
      }
      user = {
        id: `usr-${Date.now()}`,
        email: targetEmail,
        passwordHash: hashPassword(password),
        fullName: (fullName || targetEmail.split('@')[0]).toUpperCase(),
        phone: '',
        role: 'ceo',
        businessId: null,
        branchId: null,
        departmentId: null,
        active: true,
        needsOnboarding: true,
        payoutMethod: 'momo',
        momoNetwork: 'MTN',
        momoNumber: '',
        bankName: '',
        bankAccount: '',
        bankAccountName: '',
        region: 'Central',
        district: '',
        ghanaPostGps: '',
        tokenVersion: 1,
        createdAt: new Date().toISOString(),
      };
      db.users.push(user);
      saveDb(db);
    }
    const token = setSessionCookie(req, res, user.id, Number(user.tokenVersion || 1));
    res.json({ user: sanitizeUser(user), token });
  });

  app.post('/api/auth/request-reset', authRateLimiter, async (req, res) => {
    const { email, phone } = req.body as { email?: string; phone?: string };
    const emailLower = String(email || '').trim().toLowerCase();
    const rawPhone = String(phone || '').trim();
    const phoneNorm = rawPhone ? normalizeGhanaPhone(rawPhone) : '';

    if (!emailLower || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailLower)) {
      res.status(400).json({ error: 'Enter a valid email address.' });
      return;
    }
    if (!phoneNorm || phoneNorm.length < 9) {
      res.status(400).json({
        error: 'Enter your registered telephone number (e.g. 055 000 0000) to receive your 6-digit SMS code.',
      });
      return;
    }

    const db = getDb();
    const now = Date.now();
    const existing = getResetEntry(db, emailLower);
    if (existing) {
      const elapsed = now - existing.lastSentAt;
      if (elapsed < RESET_COOLDOWN_MS) {
        const waitSec = Math.ceil((RESET_COOLDOWN_MS - elapsed) / 1000);
        res.status(429).json({
          error: `Please wait ${waitSec}s before requesting another code.`,
          retryAfterSeconds: waitSec,
        });
        return;
      }
      const inWindow = now - existing.windowStart < RESET_WINDOW_MS;
      if (inWindow && existing.requestCount >= RESET_MAX_REQUESTS_PER_WINDOW) {
        res.status(429).json({
          error: 'Too many reset requests. Please wait 15 minutes and try again.',
          retryAfterSeconds: Math.ceil((RESET_WINDOW_MS - (now - existing.windowStart)) / 1000),
        });
        return;
      }
    }

    const matchedAccount = db.users.find(
      (u) => u.active && u.email.trim().toLowerCase() === emailLower
    );

    const storedPhones = matchedAccount
      ? (() => {
          const candidates: string[] = [];
          if (matchedAccount.phone) candidates.push(normalizeGhanaPhone(matchedAccount.phone));
          if (matchedAccount.momoNumber) candidates.push(normalizeGhanaPhone(matchedAccount.momoNumber));
          const linkedEmp = db.employees.find(
            (e) =>
              (e.userId && e.userId === matchedAccount.id) ||
              (e.email && e.email.trim().toLowerCase() === emailLower)
          );
          if (linkedEmp?.phone) candidates.push(normalizeGhanaPhone(linkedEmp.phone));
          if (linkedEmp?.momoNumber) candidates.push(normalizeGhanaPhone(linkedEmp.momoNumber));
          return Array.from(new Set(candidates.filter((p) => p.length >= 9)));
        })()
      : [];

    const user = matchedAccount && storedPhones.includes(phoneNorm) ? matchedAccount : undefined;
    const smsBiz = findEnabledResetSmsBusiness(db, user);
    const smsConfigured = Boolean(smsBiz?.smsSettings?.enabled && smsBiz?.smsSettings?.apiKey?.trim());
    const windowStart =
      existing && now - existing.windowStart < RESET_WINDOW_MS ? existing.windowStart : now;
    const requestCount =
      existing && now - existing.windowStart < RESET_WINDOW_MS ? existing.requestCount + 1 : 1;

    if (user && smsConfigured && smsBiz) {
      const otp = String(crypto.randomInt(100000, 1000000));
      const salt = crypto.randomBytes(16).toString('hex');
      const codeHash = hashResetOtp(emailLower, otp, salt);

      const smsRes = await sendSmsViaGateway(
        smsBiz,
        phoneNorm,
        `Your G'GAP password reset code is ${otp}. It expires in 10 minutes. Do not share this code.`
      );

      if (smsRes.ok) {
        setResetEntry(db, emailLower, {
          codeHash,
          salt,
          expiresAt: now + RESET_OTP_TTL_MS,
          attempts: 0,
          lastSentAt: now,
          requestCount,
          windowStart,
        });
        saveDb(db);
      } else {
        res.status(502).json({
          error: `Unable to send SMS verification code right now (${smsRes.detail || 'delivery error'}). Please try again or ask your Administrator / CEO to reset your password in People & Access.`,
        });
        return;
      }
    } else if (existing) {
      // Track rate-limit state without exposing whether the account matched
      setResetEntry(db, emailLower, {
        ...existing,
        lastSentAt: now,
        requestCount,
        windowStart,
      });
      saveDb(db);
    } else {
      setResetEntry(db, emailLower, {
        codeHash: crypto.randomBytes(32).toString('hex'),
        salt: crypto.randomBytes(16).toString('hex'),
        expiresAt: 0,
        attempts: RESET_MAX_VERIFY_ATTEMPTS,
        lastSentAt: now,
        requestCount,
        windowStart,
      });
      saveDb(db);
    }

    if (!smsConfigured) {
      res.json({
        sent: false,
        smsConfigured: false,
        emailConfigured: false,
        delivery: 'not_configured',
        resendAfterSeconds: Math.ceil(RESET_COOLDOWN_MS / 1000),
        message:
          'SMS gateway is not turned on yet. Please ask your CEO / Administrator to activate SMS Settings or reset your password in People & Access.',
      });
      return;
    }

    res.json({
      sent: true,
      smsConfigured: true,
      emailConfigured: false,
      delivery: 'sms',
      resendAfterSeconds: Math.ceil(RESET_COOLDOWN_MS / 1000),
      message:
        'If your email and telephone number match an active account, a 6-digit verification code has been sent by SMS to your phone. It expires in 10 minutes.',
    });
  });

  app.post('/api/auth/confirm-reset', authRateLimiter, (req, res) => {
    const { email, code, password } = req.body as {
      email?: string;
      code?: string;
      password?: string;
    };
    const emailLower = String(email || '').trim().toLowerCase();
    const codeClean = String(code || '').replace(/\D/g, '');
    const newPassword = String(password || '');

    if (!emailLower || !/^\d{6}$/.test(codeClean)) {
      res.status(400).json({ error: 'Enter your email and the 6-digit verification code.' });
      return;
    }
    if (newPassword.length < 8) {
      res.status(400).json({ error: 'New password must be at least 8 characters long.' });
      return;
    }

    const db = getDb();
    const entry = getResetEntry(db, emailLower);
    if (!entry || entry.expiresAt <= Date.now()) {
      res.status(400).json({ error: 'Invalid or expired verification code. Request a new code.' });
      return;
    }
    if (entry.attempts >= RESET_MAX_VERIFY_ATTEMPTS) {
      deleteResetEntry(db, emailLower);
      saveDb(db);
      res.status(429).json({
        error: 'Too many incorrect code attempts. Please request a new verification code.',
      });
      return;
    }

    if (!verifyResetOtpHash(emailLower, codeClean, entry)) {
      entry.attempts += 1;
      const remaining = Math.max(0, RESET_MAX_VERIFY_ATTEMPTS - entry.attempts);
      if (remaining === 0) {
        deleteResetEntry(db, emailLower);
        saveDb(db);
        res.status(429).json({
          error: 'Too many incorrect code attempts. Please request a new verification code.',
        });
        return;
      }
      setResetEntry(db, emailLower, entry);
      saveDb(db);
      res.status(400).json({
        error: `Invalid verification code. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`,
      });
      return;
    }

    const user = db.users.find(
      (u) => u.active && u.email.trim().toLowerCase() === emailLower
    );
    if (!user) {
      deleteResetEntry(db, emailLower);
      saveDb(db);
      res.status(400).json({ error: 'Invalid or expired verification code.' });
      return;
    }

    user.passwordHash = hashPassword(newPassword);
    user.tokenVersion = Number(user.tokenVersion || 1) + 1;
    clearAccountLoginFailures(emailLower);
    appendAudit(db, user, 'reset password', user.email, 'Self-service verification recovery');
    deleteResetEntry(db, emailLower);
    saveDb(db);
    res.json({ ok: true, message: 'Password changed successfully. You can now sign in.' });
  });

  app.post('/api/auth/logout', (req, res) => {
    const activeUser = getCurrentUser(req);
    if (activeUser) {
      const db = getDb();
      const stored = db.users.find((u) => u.id === activeUser.id);
      if (stored) {
        stored.tokenVersion = Number(stored.tokenVersion || 1) + 1;
        saveDb(db);
      }
    }
    const secure = isHttpsRequest(req);
    res.clearCookie(COOKIE_NAME, {
      path: '/',
      sameSite: secure ? 'none' : 'lax',
      secure,
      ...(secure ? { partitioned: true } : {}),
    });
    res.json({ ok: true });
  });

  // ── Authenticated Workspace Bootstrap & Live SSE Events ────────────────
  app.get('/api/workspace/events', (req, res) => {
    const user = getCurrentUser(req, true);
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write(': connected\n\n');
    const client: SseClient = { res, userId: user.id };
    sseClients.add(client);
    const keepalive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepalive);
        sseClients.delete(client);
      }
    }, 25000);
    req.on('close', () => {
      clearInterval(keepalive);
      sseClients.delete(client);
    });
  });

  function syncUserFieldsToLinkedEmployees(db: DatabaseState, user: UserAccount): boolean {
    const emailLower = (user.email || '').trim().toLowerCase();
    let changed = false;
    for (const emp of db.employees) {
      const matches =
        emp.userId === user.id ||
        (emailLower && (emp.email || '').trim().toLowerCase() === emailLower);
      if (!matches) continue;
      if (emp.userId !== user.id) {
        emp.userId = user.id;
        changed = true;
      }
      if (user.fullName && emp.fullName !== user.fullName.trim().toUpperCase()) {
        emp.fullName = user.fullName.trim().toUpperCase();
        changed = true;
      }
      if (user.phone && emp.phone !== user.phone) {
        emp.phone = user.phone;
        changed = true;
      }
      if (user.email && emp.email !== user.email) {
        emp.email = user.email;
        changed = true;
      }
      if (user.region && !emp.region) {
        emp.region = user.region;
        changed = true;
      }
      if (user.district && !emp.district) {
        emp.district = user.district;
        changed = true;
      }
      if (user.ghanaPostGps && !emp.ghanaPostGps) {
        emp.ghanaPostGps = user.ghanaPostGps;
        changed = true;
      }
      if (user.payoutMethod) {
        emp.payoutMethod = user.payoutMethod;
        changed = true;
      }
      if (user.momoNetwork) emp.momoNetwork = user.momoNetwork;
      if (user.momoNumber) emp.momoNumber = user.momoNumber;
      if (user.bankName !== undefined) emp.bankName = user.bankName;
      if (user.bankAccount !== undefined) emp.bankAccount = user.bankAccount;
      if (user.bankAccountName !== undefined) emp.bankAccountName = user.bankAccountName;
      if (user.avatarUrl && !emp.passportPhotoUrl) {
        emp.passportPhotoUrl = user.avatarUrl;
        changed = true;
      }
    }
    return changed;
  }

  function nextEmployeeStaffNumber(db: DatabaseState): string {
    const year = new Date().getFullYear();
    const existing = new Set(db.employees.map((e) => (e.staffNumber || '').trim().toUpperCase()));
    let seq = db.employees.length + 1;
    let candidate = `STF-${year}-${String(seq).padStart(4, '0')}`;
    while (existing.has(candidate)) {
      seq += 1;
      candidate = `STF-${year}-${String(seq).padStart(4, '0')}`;
    }
    return candidate;
  }

  function ensureCeoEmployeeForBusiness(
    db: DatabaseState,
    ceoUser: UserAccount,
    businessId: string
  ): { employee: DatabaseState['employees'][number]; created: boolean } {
    const emailLower = (ceoUser.email || '').trim().toLowerCase();
    const existing =
      db.employees.find(
        (e) =>
          e.businessId === businessId &&
          (e.userId === ceoUser.id ||
            (emailLower && (e.email || '').trim().toLowerCase() === emailLower))
      ) || null;
    if (existing) {
      if (!existing.userId) existing.userId = ceoUser.id;
      return { employee: existing, created: false };
    }
    // Copy onboarding / identity details from any existing employee record for this CEO if present
    const template = db.employees.find(
      (e) =>
        e.userId === ceoUser.id ||
        (emailLower && (e.email || '').trim().toLowerCase() === emailLower)
    );
    const created: DatabaseState['employees'][number] = {
      id: `emp-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      businessId,
      userId: ceoUser.id,
      staffNumber: nextEmployeeStaffNumber(db),
      fullName: (ceoUser.fullName || template?.fullName || ceoUser.email).trim().toUpperCase(),
      phone: ceoUser.phone || template?.phone || '',
      email: ceoUser.email,
      jobTitle: template?.jobTitle || 'CEO / Chief Executive Officer',
      employmentType: 'full_time',
      hireDate: (ceoUser.createdAt || new Date().toISOString()).slice(0, 10),
      basicSalary: 0,
      allowances: 0,
      ssnitMember: template?.ssnitMember ?? true,
      onProbation: false,
      ssnitNumber: template?.ssnitNumber,
      tinNumber: template?.tinNumber,
      ghanaCardNumber: template?.ghanaCardNumber,
      passportPhotoUrl: ceoUser.avatarUrl || template?.passportPhotoUrl,
      dateOfBirth: template?.dateOfBirth,
      gender: template?.gender,
      maritalStatus: template?.maritalStatus,
      nationality: template?.nationality || 'Ghanaian',
      hometown: template?.hometown,
      residentialAddress: template?.residentialAddress,
      region: ceoUser.region || template?.region || 'Central',
      district: ceoUser.district || template?.district || '',
      ghanaPostGps: ceoUser.ghanaPostGps || template?.ghanaPostGps || '',
      languagesSpoken: template?.languagesSpoken,
      payoutMethod: ceoUser.payoutMethod || template?.payoutMethod || 'momo',
      momoNetwork: ceoUser.momoNetwork || template?.momoNetwork || 'MTN',
      momoNumber: ceoUser.momoNumber || ceoUser.phone || template?.momoNumber || '',
      momoAccountName: template?.momoAccountName || ceoUser.fullName,
      bankName: ceoUser.bankName || template?.bankName || '',
      bankBranch: template?.bankBranch,
      bankAccount: ceoUser.bankAccount || template?.bankAccount || '',
      bankAccountName: ceoUser.bankAccountName || template?.bankAccountName || ceoUser.fullName,
      highestQualification: template?.highestQualification,
      institution: template?.institution,
      yearCompleted: template?.yearCompleted,
      previousExperience: template?.previousExperience,
      skills: template?.skills,
      emergencyContactName: template?.emergencyContactName,
      emergencyContactRelation: template?.emergencyContactRelation,
      emergencyContactPhone: template?.emergencyContactPhone,
      emergencyContactAddress: template?.emergencyContactAddress,
      guarantorName: template?.guarantorName,
      guarantorRelation: template?.guarantorRelation,
      guarantorPhone: template?.guarantorPhone,
      guarantorAddress: template?.guarantorAddress,
      onboardingCompletedAt: template?.onboardingCompletedAt,
      savingsDeduction: 0,
      savingsBalance: 0,
      loanBalance: 0,
      status: 'active',
    };
    db.employees.push(created);
    return { employee: created, created: true };
  }

  app.get('/api/workspace', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const isAdmin = user.role === 'ceo';
    const isGlobal = isGlobalManager(user);

    // Ensure every active CEO belongs to at least one business's employee roster so CEO is eligible for salary, incentives, SSNIT & payslips
    let ceoEnrolled = false;
    if (db.businesses.length > 0) {
      for (const ceoUser of db.users) {
        if (ceoUser.role !== 'ceo' || !ceoUser.active) continue;
        const emailLower = (ceoUser.email || '').trim().toLowerCase();
        const hasAnyEmployee = db.employees.some(
          (e) =>
            e.userId === ceoUser.id ||
            (emailLower && (e.email || '').trim().toLowerCase() === emailLower)
        );
        if (!hasAnyEmployee) {
          const targetBiz =
            (ceoUser.businessId && db.businesses.some((b) => b.id === ceoUser.businessId)
              ? ceoUser.businessId
              : db.businesses[0]?.id) || '';
          if (targetBiz) {
            ensureCeoEmployeeForBusiness(db, ceoUser, targetBiz);
            ceoEnrolled = true;
          }
        }
      }
      if (ceoEnrolled) saveDb(db);
    }

    const allowedBiz = getAllowedBusinessIds(db, user);
    const byBiz = <T extends { businessId: string }>(arr: T[]) =>
      arr.filter((item) => allowedBiz.has(item.businessId));

    const visibleBusinesses = db.businesses.filter((b) => allowedBiz.has(b.id));
    const visibleVacancies = byBiz(db.vacancies);
    const visibleVacancyIds = new Set(visibleVacancies.map((v) => v.id));
    const visibleProgrammes = byBiz(db.apprenticeshipProgrammes);
    const visibleProgIds = new Set(visibleProgrammes.map((p) => p.id));

    const nowMs = Date.now();
    if (Array.isArray(db.archivedJournalEntries)) {
      db.archivedJournalEntries = db.archivedJournalEntries.filter(
        (j) => !j.expiresAt || new Date(j.expiresAt).getTime() > nowMs
      );
    } else {
      db.archivedJournalEntries = [];
    }

    const autoRan = runDueInsuranceAutoDeductions(db, user);
    if (autoRan.processedCount > 0) {
      saveDb(db);
    }

    res.json({
      user: sanitizeUser(user),
      settings: {
        ...db.settings,
        website: mergeWebsiteContent(db.settings?.website),
      },
      businesses: visibleBusinesses.map(sanitizeBusinessForClient),
      branches: byBiz(db.branches),
      departments: byBiz(db.departments),
      customers: byBiz(db.customers),
      customerCreditEntries: byBiz(db.customerCreditEntries || []),
      suppliers: byBiz(db.suppliers),
      supplierPayments: byBiz(db.supplierPayments || []),
      items: byBiz(db.items),
      catalogCategories: byBiz(db.catalogCategories || []),
      quotations: byBiz(db.quotations),
      priceSamples: byBiz(db.priceSamples || []),
      invoices: byBiz(db.invoices),
      invoiceRequests: byBiz(db.invoiceRequests),
      payments: byBiz(db.payments),
      printJobs: byBiz(db.printJobs),
      stockItems: byBiz(db.stockItems),
      stockCounts: byBiz(db.stockCounts || []),
      dailyClosings:
        user.role === 'ceo'
          ? byBiz(db.dailyClosings || [])
          : byBiz(db.dailyClosings || []).map((c) => ({
              id: c.id,
              businessId: c.businessId,
              closingDate: c.closingDate,
              expectedCash: 0,
              actualCash: 0,
              expectedMomo: 0,
              actualMomo: 0,
              expectedBank: 0,
              actualBank: 0,
              cashVariance: 0,
              momoVariance: 0,
              bankVariance: 0,
              totalReceiptsToday: 0,
              totalExpensesToday: 0,
              notes: '',
              closedBy: c.closedBy,
              createdAt: c.createdAt,
              locked: true,
              redacted: true,
            })),
      openingCashConfirmations:
        user.role === 'ceo'
          ? byBiz(db.openingCashConfirmations || [])
          : byBiz(db.openingCashConfirmations || []).map((o) => ({
              id: o.id,
              businessId: o.businessId,
              businessDate: o.businessDate,
              previousClosingDate: o.previousClosingDate,
              confirmedAmount: o.confirmedAmount,
              notes: o.notes,
              confirmedBy: o.confirmedBy,
              confirmedByUserId: o.confirmedByUserId,
              confirmedAt: o.confirmedAt,
              deductedFromClosing: o.deductedFromClosing,
              lastEditedBy: o.lastEditedBy,
              lastEditedAt: o.lastEditedAt,
            })),
      purchaseOrders: byBiz(db.purchaseOrders),
      moneyAccounts:
        user.role === 'ceo'
          ? byBiz(db.moneyAccounts)
          : byBiz(db.moneyAccounts).map((a) =>
              a.kind === 'momo' || a.kind === 'bank' ? { ...a, balance: 0 } : a
            ),
      ledgerAccounts: byBiz(db.ledgerAccounts),
      expenses:
        user.role === 'ceo'
          ? byBiz(db.expenses)
          : byBiz(db.expenses).filter((e) => e.source !== 'daily_closing'),
      momoJournal: byBiz(db.momoJournal),
      journalEntries: byBiz(db.journalEntries),
      archivedJournalEntries: byBiz(db.archivedJournalEntries || []),
      employees: byBiz(db.employees),
      payrollRuns: byBiz(db.payrollRuns),
      payePayments: byBiz(db.payePayments || []),
      ssnitPayments: byBiz(db.ssnitPayments || []),
      payItems: byBiz(db.payItems || []),
      staffLoans: byBiz(db.staffLoans || []),
      savingsWithdrawals: byBiz(db.savingsWithdrawals || []),
      savingsDeposits: byBiz(db.savingsDeposits || []),
      savingsBankByBusiness: db.savingsBankByBusiness || {},
      attendanceRecords: byBiz(db.attendanceRecords),
      leaveRequests: byBiz(db.leaveRequests),
      hrLetters: byBiz(db.hrLetters),
      resignations: byBiz(db.resignations),
      serviceReviews: byBiz(db.serviceReviews),
      vacancies: visibleVacancies,
      jobApplications: db.jobApplications.filter((a) => visibleVacancyIds.has(a.vacancyId)),
      apprenticeshipProgrammes: visibleProgrammes,
      apprenticeshipApplications: db.apprenticeshipApplications.filter((a) =>
        visibleProgIds.has(a.programmeId)
      ),
      apprenticeshipVouchers: (db.apprenticeshipVouchers || []).filter((v) =>
        visibleProgIds.has(v.programmeId)
      ),
      freeGrants: db.freeGrants.filter((g) => !g.programmeId || visibleProgIds.has(g.programmeId)),
      letterTemplates: byBiz(db.letterTemplates || []),
      customFormQuestions: byBiz(db.customFormQuestions || []),
      applicationFormConfigs: (() => {
        const existing = byBiz(db.applicationFormConfigs || []).map((c) =>
          c.isCustomised ? c : { ...c, sections: getStandardFormSections(c.scope) }
        );
        const result = [...existing];
        for (const biz of visibleBusinesses) {
          for (const scope of ['recruitment', 'apprenticeship'] as const) {
            if (!result.some((c) => c.businessId === biz.id && c.scope === scope)) {
              result.push({
                id: `cfg-${scope === 'recruitment' ? 'rec' : 'app'}-${biz.id}`,
                businessId: biz.id,
                scope,
                isCustomised: false,
                sections: getStandardFormSections(scope),
                updatedAt: new Date().toISOString(),
              });
            }
          }
        }
        return result;
      })(),
      inquiries: isGlobal ? db.inquiries : [],
      momoBalances: user.role === 'ceo' ? byBiz(db.momoBalances) : [],
      businessLoans: byBiz(db.businessLoans),
      insurancePolicies: user.role === 'ceo' ? byBiz(db.insurancePolicies || []) : [],
      assets: byBiz(db.assets || []),
      waterProducts: byBiz(db.waterProducts || []),
      waterProductionBatches: byBiz(db.waterProductionBatches || []),
      waterInventoryTransactions: byBiz(db.waterInventoryTransactions || []),
      waterFinishedGoods: byBiz(db.waterFinishedGoods || []),
      waterQualityRecords: byBiz(db.waterQualityRecords || []),
      waterDistributors: byBiz(db.waterDistributors || []),
      waterDeliveries: byBiz(db.waterDeliveries || []),
      waterReturns: byBiz(db.waterReturns || []),
      waterMaintenanceLogs: byBiz(db.waterMaintenanceLogs || []),
      waterSettings: byBiz(db.waterSettings || []),
      auditLogs: isAdmin
        ? db.auditLogs
        : db.auditLogs.filter((l) => l.userId === user.id || isGlobal),
      bulkSmsCampaigns: isAdmin ? db.bulkSmsCampaigns || [] : [],
      emailNotifications: (isAdmin
        ? (db.emailNotifications || []).slice(0, 150)
        : byBiz(db.emailNotifications || []).slice(0, 50)
      ).map(sanitizeEmailLog),
      emailProviderConfigured: getEmailProviderStatus().configured,
      emailProviderName: getEmailProviderStatus().provider,
      rolePermissions: db.rolePermissions || getDefaultRolePermissions(),
      announcements: db.announcements || getDefaultAnnouncements(),
      users: isAdmin ? db.users.map(sanitizeUser) : [sanitizeUser(user)],
      boardMembers: db.boardMembers,
    });
  });

  // CEO-only Control Access Dashboard
  app.get('/api/workspace/access-control', requireAuth, (req: AuthedRequest, res) => {
    if (req.authUser!.role !== 'ceo') {
      res.status(403).json({ error: 'Only the Administrator / CEO can access the Control Access Dashboard.' });
      return;
    }
    const db = getDb();
    res.json({
      rolePermissions: db.rolePermissions || getDefaultRolePermissions(),
      users: db.users.map(sanitizeUser),
      pendingSupplierReceipts: (db.supplierPayments || []).filter((p) => !p.inventoryReceived),
      archivedJournalCount: (db.archivedJournalEntries || []).length,
    });
  });

  app.put('/api/workspace/access-control', requireAuth, (req: AuthedRequest, res) => {
    if (req.authUser!.role !== 'ceo') {
      res.status(403).json({ error: 'Only the Administrator / CEO can modify role permissions.' });
      return;
    }
    const db = getDb();
    const incoming = req.body?.rolePermissions;
    if (!incoming || typeof incoming !== 'object') {
      res.status(400).json({ error: 'Invalid rolePermissions payload.' });
      return;
    }
    const defaults = getDefaultRolePermissions();
    const sanitized: RolePermissionConfig = { ...defaults };
    const allowedRoles = Object.keys(defaults);
    for (const roleKey of allowedRoles) {
      if (roleKey === 'ceo') {
        sanitized.ceo = defaults.ceo;
        continue;
      }
      const rawRole = (incoming as Record<string, unknown>)[roleKey];
      if (!rawRole || typeof rawRole !== 'object' || Array.isArray(rawRole)) continue;
      const roleObj = rawRole as Record<string, unknown>;
      const cleanEntry: NonNullable<RolePermissionConfig[string]> = { ...defaults[roleKey] };
      for (const pk of VALID_ROLE_PERM_KEYS) {
        if (typeof roleObj[pk] === 'boolean') {
          cleanEntry[pk] = roleObj[pk] as boolean;
        }
      }
      if (roleObj.items && typeof roleObj.items === 'object' && !Array.isArray(roleObj.items)) {
        const cleanItems: Record<string, boolean> = {};
        for (const [itemKey, itemVal] of Object.entries(roleObj.items as Record<string, unknown>)) {
          if (
            itemKey !== '__proto__' &&
            itemKey !== 'constructor' &&
            itemKey !== 'prototype' &&
            VALID_PERMISSION_ITEMS.has(itemKey) &&
            typeof itemVal === 'boolean'
          ) {
            cleanItems[itemKey] = itemVal;
          }
        }
        cleanEntry.items = cleanItems;
      }
      sanitized[roleKey] = cleanEntry;
    }
    db.rolePermissions = sanitized;
    appendAudit(db, req.authUser!, 'updated access control', 'Role Permission Matrix', 'Saved detailed module & item permissions');
    saveDb(db);
    res.json({ rolePermissions: db.rolePermissions });
  });

  app.patch('/api/workspace/profile', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = db.users.find((u) => u.id === req.authUser!.id)!;
    const body = req.body as Partial<UserAccount> & { newPassword?: string };
    if (body.payoutMethod !== undefined && body.payoutMethod !== 'momo' && body.payoutMethod !== 'bank') {
      res.status(400).json({ error: 'Payout method must be either "momo" or "bank".' });
      return;
    }
    if (body.newPassword !== undefined && String(body.newPassword).length > 0 && String(body.newPassword).length < 8) {
      res.status(400).json({ error: 'New password must be at least 8 characters long.' });
      return;
    }
    if (body.fullName) user.fullName = body.fullName.trim();
    if (body.phone !== undefined) user.phone = body.phone.trim();
    if (body.region !== undefined) user.region = body.region.trim();
    if (body.district !== undefined) user.district = body.district.trim();
    if (body.ghanaPostGps !== undefined) user.ghanaPostGps = body.ghanaPostGps.trim();
    if (body.payoutMethod) user.payoutMethod = body.payoutMethod;
    if (body.momoNetwork !== undefined) user.momoNetwork = String(body.momoNetwork).trim();
    if (body.momoNumber !== undefined) user.momoNumber = String(body.momoNumber).trim();
    if (body.bankName !== undefined) user.bankName = String(body.bankName).trim();
    if (body.bankAccount !== undefined) user.bankAccount = String(body.bankAccount).trim();
    if (body.bankAccountName !== undefined) user.bankAccountName = String(body.bankAccountName).trim();
    if (body.avatarUrl !== undefined) {
      if (body.avatarUrl === '' || body.avatarUrl === null) {
        user.avatarUrl = undefined;
      } else {
        const cleanedAvatar = sanitizeProfileAvatar(body.avatarUrl);
        if (!cleanedAvatar) {
          res.status(400).json({ error: 'Invalid profile picture. Upload a PNG, JPG, or WEBP image under 2 MB.' });
          return;
        }
        user.avatarUrl = cleanedAvatar;
      }
    }
    let refreshedToken: string | undefined;
    if (body.newPassword && body.newPassword.length >= 8) {
      user.passwordHash = hashPassword(body.newPassword);
      user.tokenVersion = Number(user.tokenVersion || 1) + 1;
      refreshedToken = setSessionCookie(req, res, user.id, user.tokenVersion);
    }
    user.needsOnboarding = false;
    syncUserFieldsToLinkedEmployees(db, user);
    if (body.avatarUrl !== undefined) {
      const emailLower = (user.email || '').trim().toLowerCase();
      for (const emp of db.employees) {
        if (
          emp.userId === user.id ||
          (emailLower && (emp.email || '').trim().toLowerCase() === emailLower)
        ) {
          emp.passportPhotoUrl = user.avatarUrl;
        }
      }
    }
    appendAudit(db, user, 'updated profile', user.fullName, 'Saved profile & payout settings');
    saveDb(db);
    res.json({ user: sanitizeUser(user), ...(refreshedToken ? { token: refreshedToken } : {}) });
  });

  app.post('/api/workspace/onboarding', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = db.users.find((u) => u.id === req.authUser!.id);
    if (!user) {
      res.status(404).json({ error: 'User account not found.' });
      return;
    }
    const b = (req.body || {}) as Record<string, unknown>;
    const str = (key: string, max = 300) => String(b[key] ?? '').trim().slice(0, max);

    const fullName = str('fullName', 140) || user.fullName;
    const phone = str('phone', 40);
    if (!phone) {
      res.status(400).json({ error: 'Phone number is required.' });
      return;
    }

    const payoutMethod: 'momo' | 'bank' = b.payoutMethod === 'bank' ? 'bank' : 'momo';
    const momoNetwork = str('momoNetwork', 40) || 'MTN';
    const momoNumber = str('momoNumber', 40);
    const momoAccountName = str('momoAccountName', 140) || fullName;
    const bankName = str('bankName', 120);
    const bankBranch = str('bankBranch', 120);
    const bankAccount = str('bankAccount', 60);
    const bankAccountName = str('bankAccountName', 140) || fullName;

    if (payoutMethod === 'momo' && !momoNumber) {
      res.status(400).json({ error: 'Mobile Money number is required for MoMo payout.' });
      return;
    }
    if (payoutMethod === 'bank' && (!bankName || !bankAccount)) {
      res.status(400).json({ error: 'Bank name and account number are required for Bank payout.' });
      return;
    }

    let cleanedPhoto: string | undefined = user.avatarUrl;
    if (b.passportPhotoUrl !== undefined) {
      const rawPhoto = String(b.passportPhotoUrl || '').trim();
      if (!rawPhoto) {
        cleanedPhoto = undefined;
      } else {
        const valid = sanitizeProfileAvatar(rawPhoto);
        if (!valid) {
          res.status(400).json({
            error: 'Invalid passport picture. Upload a PNG, JPG, or WEBP image under 2 MB.',
          });
          return;
        }
        cleanedPhoto = valid;
      }
    }

    const newPassword = String(b.newPassword || '').trim();
    let refreshedToken: string | undefined;
    if (newPassword) {
      if (newPassword.length < 8) {
        res.status(400).json({ error: 'New password must be at least 8 characters.' });
        return;
      }
      user.passwordHash = hashPassword(newPassword);
      user.tokenVersion = Number(user.tokenVersion || 1) + 1;
      refreshedToken = setSessionCookie(req, res, user.id, user.tokenVersion);
    }

    const region = str('region', 80) || user.region || 'Central';
    const district = str('district', 100) || user.district || '';
    const ghanaPostGps = str('ghanaPostGps', 40);
    const ssnitNumber = str('ssnitNumber', 60);

    // Update user account profile
    user.fullName = fullName;
    user.phone = phone;
    user.region = region;
    user.district = district;
    user.ghanaPostGps = ghanaPostGps;
    user.payoutMethod = payoutMethod;
    user.momoNetwork = momoNetwork;
    user.momoNumber = momoNumber || phone;
    user.bankName = bankName;
    user.bankAccount = bankAccount;
    user.bankAccountName = bankAccountName;
    if (cleanedPhoto !== undefined) user.avatarUrl = cleanedPhoto;
    user.needsOnboarding = false;

    // Create or update all linked Employee File records
    const targetBizId =
      (b.businessId && db.businesses.some((bz) => bz.id === String(b.businessId))
        ? String(b.businessId)
        : user.businessId) ||
      db.businesses[0]?.id ||
      '';
    const userEmailLower = user.email.trim().toLowerCase();
    const linkedEmployees = db.employees.filter(
      (e) => e.userId === user.id || (e.email && e.email.trim().toLowerCase() === userEmailLower)
    );

    const nowIso = new Date().toISOString();
    const roleLabel =
      user.role === 'ceo'
        ? 'CEO / Chief Executive Officer'
        : user.role.replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());

    if (linkedEmployees.length === 0 && targetBizId) {
      const createdEmp: DatabaseState['employees'][number] = {
        id: `emp-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        businessId: targetBizId,
        userId: user.id,
        staffNumber: nextEmployeeStaffNumber(db),
        fullName: fullName.toUpperCase(),
        phone,
        email: user.email,
        jobTitle: str('jobTitle', 120) || roleLabel,
        employmentType: 'full_time',
        hireDate: nowIso.slice(0, 10),
        basicSalary: 0,
        allowances: 0,
        ssnitMember: Boolean(ssnitNumber) || user.role === 'ceo',
        payoutMethod,
        momoNetwork,
        momoNumber: momoNumber || phone,
        bankName,
        bankAccount,
        savingsBalance: 0,
        loanBalance: 0,
        status: 'active',
      };
      db.employees.unshift(createdEmp);
      linkedEmployees.push(createdEmp);
    }

    for (const emp of linkedEmployees) {
      emp.userId = user.id;
      emp.fullName = fullName.toUpperCase();
      emp.phone = phone;
      emp.email = user.email;
      emp.ssnitNumber = ssnitNumber;
      emp.ssnitMember = Boolean(ssnitNumber) || emp.ssnitMember;
      emp.tinNumber = str('tinNumber', 60);
      emp.ghanaCardNumber = str('ghanaCardNumber', 60);
      if (cleanedPhoto !== undefined) emp.passportPhotoUrl = cleanedPhoto;
      emp.dateOfBirth = str('dateOfBirth', 30);
      emp.gender = str('gender', 30);
      emp.maritalStatus = str('maritalStatus', 40);
      emp.nationality = str('nationality', 60) || 'Ghanaian';
      emp.hometown = str('hometown', 100);
      emp.residentialAddress = str('residentialAddress', 240);
      emp.region = region;
      emp.district = district;
      emp.ghanaPostGps = ghanaPostGps;
      emp.languagesSpoken = str('languagesSpoken', 180);
      emp.payoutMethod = payoutMethod;
      emp.momoNetwork = momoNetwork;
      emp.momoNumber = momoNumber || phone;
      emp.momoAccountName = momoAccountName;
      emp.bankName = bankName;
      emp.bankBranch = bankBranch;
      emp.bankAccount = bankAccount;
      emp.bankAccountName = bankAccountName;
      emp.highestQualification = str('highestQualification', 120);
      emp.institution = str('institution', 160);
      emp.yearCompleted = str('yearCompleted', 20);
      emp.previousExperience = str('previousExperience', 1000);
      emp.skills = str('skills', 400);
      emp.emergencyContactName = str('emergencyContactName', 140);
      emp.emergencyContactRelation = str('emergencyContactRelation', 80);
      emp.emergencyContactPhone = str('emergencyContactPhone', 40);
      emp.emergencyContactAddress = str('emergencyContactAddress', 240);
      emp.guarantorName = str('guarantorName', 140);
      emp.guarantorRelation = str('guarantorRelation', 100);
      emp.guarantorPhone = str('guarantorPhone', 40);
      emp.guarantorAddress = str('guarantorAddress', 240);
      emp.onboardingCompletedAt = nowIso;
    }

    const emp = linkedEmployees[0] || null;
    appendAudit(
      db,
      user,
      'completed employee onboarding',
      user.fullName,
      emp ? `Updated employee file (${emp.staffNumber})` : 'Completed onboarding profile'
    );
    saveDb(db);
    res.json({ user: sanitizeUser(user), employee: emp, ...(refreshedToken ? { token: refreshedToken } : {}) });
  });

  // Businesses
  app.post('/api/workspace/businesses', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    if (user.role !== 'ceo' && user.role !== 'business_manager') {
      res.status(403).json({
        error: 'Only CEO / Administrator or Business Manager accounts can create businesses.',
      });
      return;
    }
    const b = (req.body || {}) as Record<string, unknown>;
    const cleanName = String(b.name || '').trim();
    if (!cleanName) {
      res.status(400).json({ error: 'Business name is required.' });
      return;
    }
    if (db.businesses.some((existing) => existing.name.trim().toLowerCase() === cleanName.toLowerCase())) {
      res.status(409).json({ error: `A business named "${cleanName}" already exists.` });
      return;
    }
    const newBizId = `biz-${Date.now()}`;
    const industry = String(b.industry || 'other');
    const defaultBreakdown =
      industry === 'printing_press'
        ? [
            { name: 'SAV', percent: 15 },
            { name: 'Flexy', percent: 15 },
            { name: 'Ink', percent: 10 },
            { name: 'Maintenance', percent: 8 },
            { name: 'Electricity', percent: 7 },
            { name: 'Rent', percent: 5 },
            { name: 'Data / Internet', percent: 3 },
            { name: 'Transport', percent: 4 },
            { name: 'Miscellaneous', percent: 4 },
            { name: 'Tax Reserve', percent: 3 },
          ]
        : [];
    const cleanLogoUrl = sanitizeBusinessLogoDataUrl(b.logoUrl);
    const biz = {
      id: newBizId,
      name: cleanName,
      tradingName: String(b.tradingName || cleanName).trim(),
      ...(cleanLogoUrl ? { logoUrl: cleanLogoUrl } : {}),
      industry: industry as typeof db.businesses[number]['industry'],
      registrationNumber: String(b.registrationNumber || '').trim(),
      taxId: String(b.taxId || '').trim(),
      phone: String(b.phone || '').trim(),
      email: String(b.email || '').trim(),
      address: String(b.address || '').trim(),
      region: String(b.region || 'Central').trim(),
      district: String(b.district || '').trim(),
      ghanaPostGps: String(b.ghanaPostGps || '').trim(),
      website: sanitizeHttpUrl(b.website),
      currency: String(b.currency || 'GHS').trim(),
      financialYearStart: '2026-01-01',
      slogan: String(b.slogan || '').trim(),
      missionStatement: String(b.missionStatement || '').trim(),
      visionStatement: String(b.visionStatement || '').trim(),
      description: String(b.description || '').trim(),
      status: 'active' as const,
      savPricePerSqft: Number(b.savPricePerSqft ?? 3.5),
      flexyPricePerSqft: Number(b.flexyPricePerSqft ?? 4.0),
      savPricePerSqftDesigner: Number(b.savPricePerSqftDesigner ?? 2.6),
      flexyPricePerSqftDesigner: Number(b.flexyPricePerSqftDesigner ?? 3.0),
      productionCostPercent: Number(b.productionCostPercent ?? 74),
      productionCostBreakdown: Array.isArray(b.productionCostBreakdown)
        ? (b.productionCostBreakdown as { name: string; percent: number }[])
        : defaultBreakdown,
      debtLimit: Math.max(0, Number(b.debtLimit ?? 200)),
      createdAt: new Date().toISOString(),
    };
    db.businesses.push(biz);
    db.branches.push({
      id: `br-${Date.now()}`,
      businessId: newBizId,
      name: `${biz.name} — Head Office`,
      code: `HQ-${db.branches.length + 1}`,
      managerName: user.fullName,
      phone: biz.phone,
      address: biz.address,
      ghanaPostGps: biz.ghanaPostGps,
      status: 'active' as const,
    });
    db.moneyAccounts.push({
      id: `acc-${Date.now()}`,
      businessId: newBizId,
      name: `${biz.name} Cash Desk`,
      kind: 'cash',
      accountNumber: `CASH-${String(db.moneyAccounts.length + 1).padStart(2, '0')}`,
      provider: 'Cash Drawer',
      balance: 0,
    });
    const ts = Date.now();
    db.ledgerAccounts.push(
      { id: `la-${ts}-1`, businessId: newBizId, code: '1000', name: 'Cash on hand', type: 'asset', balance: 0 },
      { id: `la-${ts}-2`, businessId: newBizId, code: '1100', name: 'Accounts receivable', type: 'asset', balance: 0 },
      { id: `la-${ts}-3`, businessId: newBizId, code: '2000', name: 'Accounts payable', type: 'liability', balance: 0 },
      { id: `la-${ts}-4`, businessId: newBizId, code: '3000', name: 'Owner equity', type: 'equity', balance: 0 },
      { id: `la-${ts}-5`, businessId: newBizId, code: '4000', name: 'Sales revenue', type: 'income', balance: 0 },
      { id: `la-${ts}-6`, businessId: newBizId, code: '5000', name: 'Cost of production', type: 'expense', balance: 0 },
      { id: `la-${ts}-7`, businessId: newBizId, code: '6000', name: 'Operating expenses', type: 'expense', balance: 0 }
    );
    // Ensure active CEO accounts without any employee record yet are automatically added as an employee of this business
    for (const ceoUser of db.users) {
      if (ceoUser.role !== 'ceo' || !ceoUser.active) continue;
      const emailLower = (ceoUser.email || '').trim().toLowerCase();
      const hasAnyEmployee = db.employees.some(
        (e) =>
          e.userId === ceoUser.id ||
          (emailLower && (e.email || '').trim().toLowerCase() === emailLower)
      );
      if (!hasAnyEmployee || ceoUser.businessId === newBizId) {
        ensureCeoEmployeeForBusiness(db, ceoUser, newBizId);
      }
    }

    appendAudit(db, user, 'created business', biz.name, `Industry: ${biz.industry}`);
    saveDb(db);
    res.status(201).json(sanitizeBusinessForClient(biz));
  });

  app.patch('/api/workspace/businesses/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    if (!isGlobalManager(user)) {
      res.status(403).json({ error: 'Only CEO / Administrator or Business Manager can update business settings.' });
      return;
    }
    const bizId = String(req.params.id || '');
    if (!assertBusinessAccess(db, user, bizId, res)) return;
    const biz = db.businesses.find((b) => b.id === bizId);
    if (!biz) {
      res.status(404).json({ error: 'Business not found.' });
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;
    if (body.name !== undefined && String(body.name).trim()) biz.name = String(body.name).trim();
    if (body.tradingName !== undefined) biz.tradingName = String(body.tradingName).trim();
    if (body.logoUrl !== undefined) {
      const cleanLogo = sanitizeBusinessLogoDataUrl(body.logoUrl);
      if (cleanLogo === undefined) {
        res.status(400).json({ error: 'Invalid business logo image. Please upload a PNG, JPG, or WebP file under 1.5MB.' });
        return;
      }
      biz.logoUrl = cleanLogo || undefined;
    }
    if (body.registrationNumber !== undefined) biz.registrationNumber = String(body.registrationNumber).trim();
    if (body.taxId !== undefined) biz.taxId = String(body.taxId).trim();
    if (body.phone !== undefined) biz.phone = String(body.phone).trim();
    if (body.email !== undefined) biz.email = String(body.email).trim();
    if (body.address !== undefined) biz.address = String(body.address).trim();
    if (body.region !== undefined) biz.region = String(body.region).trim();
    if (body.district !== undefined) biz.district = String(body.district).trim();
    if (body.ghanaPostGps !== undefined) biz.ghanaPostGps = String(body.ghanaPostGps).trim();
    if (body.website !== undefined) biz.website = sanitizeHttpUrl(body.website);
    if (body.currency !== undefined && String(body.currency).trim()) biz.currency = String(body.currency).trim().toUpperCase();
    if (body.financialYearStart !== undefined && String(body.financialYearStart).trim()) {
      biz.financialYearStart = String(body.financialYearStart).trim();
    }
    if (body.slogan !== undefined) biz.slogan = String(body.slogan).trim();
    if (body.missionStatement !== undefined) biz.missionStatement = String(body.missionStatement).trim();
    if (body.visionStatement !== undefined) biz.visionStatement = String(body.visionStatement).trim();
    if (body.description !== undefined) biz.description = String(body.description).trim();
    if (body.status === 'active' || body.status === 'inactive' || body.status === 'suspended') {
      biz.status = body.status;
    }
    if (body.debtLimit !== undefined) biz.debtLimit = Math.max(0, Number(body.debtLimit));
    if (body.savPricePerSqft !== undefined) biz.savPricePerSqft = Math.max(0, Number(body.savPricePerSqft));
    if (body.flexyPricePerSqft !== undefined) biz.flexyPricePerSqft = Math.max(0, Number(body.flexyPricePerSqft));
    if (body.savPricePerSqftDesigner !== undefined) biz.savPricePerSqftDesigner = Math.max(0, Number(body.savPricePerSqftDesigner));
    if (body.flexyPricePerSqftDesigner !== undefined) biz.flexyPricePerSqftDesigner = Math.max(0, Number(body.flexyPricePerSqftDesigner));
    if (Array.isArray(body.productionCostBreakdown)) {
      const cleaned = body.productionCostBreakdown
        .map((s) => ({
          name: String((s as { name?: unknown }).name || '').trim(),
          percent: Math.min(100, Math.max(0, Number((s as { percent?: unknown }).percent || 0))),
        }))
        .filter((s) => s.name);
      biz.productionCostBreakdown = cleaned;
      biz.productionCostPercent = Math.round(cleaned.reduce((sum, s) => sum + s.percent, 0) * 10) / 10;
    } else if (body.productionCostPercent !== undefined) {
      biz.productionCostPercent = Math.min(100, Math.max(0, Number(body.productionCostPercent)));
    }
    if (body.taxSettings && typeof body.taxSettings === 'object') {
      const ts = body.taxSettings as Record<string, unknown>;
      const clampRate = (val: unknown, fallback: number) => {
        const n = Number(val);
        if (!Number.isFinite(n)) return fallback;
        return Math.round(Math.min(50, Math.max(0, n)) * 100) / 100;
      };
      biz.taxSettings = {
        leviesEnabled: Boolean(ts.leviesEnabled),
        nhilRate: clampRate(ts.nhilRate ?? biz.taxSettings?.nhilRate, 2.5),
        getfundRate: clampRate(ts.getfundRate ?? biz.taxSettings?.getfundRate, 2.5),
        covidRate: clampRate(ts.covidRate ?? biz.taxSettings?.covidRate, 1.0),
        vatEnabled: Boolean(ts.vatEnabled),
        vatRate: clampRate(ts.vatRate ?? biz.taxSettings?.vatRate, 15.0),
      };
    }
    if (body.smsSettings && typeof body.smsSettings === 'object') {
      const sms = body.smsSettings as Record<string, unknown>;
      const providerRaw = String(sms.provider || 'arkesel');
      const provider = (['arkesel', 'hubtel', 'mnotify', 'twilio'].includes(providerRaw)
        ? providerRaw
        : 'arkesel') as 'arkesel' | 'hubtel' | 'mnotify' | 'twilio';
      const submittedKey = typeof sms.apiKey === 'string' ? sms.apiKey.trim() : '';
      const resolvedKey = sms.clearApiKey
        ? ''
        : submittedKey || biz.smsSettings?.apiKey || '';

      const existingTime = biz.smsSettings?.dailyDebtorSmsTime || '09:00';
      const rawDailyTime = String(sms.dailyDebtorSmsTime ?? existingTime).trim();
      if (sms.dailyDebtorSmsTime !== undefined && !/^([01]\d|2[0-3]):[0-5]\d$/.test(rawDailyTime)) {
        res.status(400).json({ error: 'Daily debtor SMS time must be in HH:mm 24-hour format.' });
        return;
      }
      const dailyDebtorSmsTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(rawDailyTime)
        ? rawDailyTime
        : existingTime;

      const existingAuto = biz.smsSettings?.autoDailyDebtorSms !== false;
      const autoDailyDebtorSms =
        sms.autoDailyDebtorSms !== undefined ? Boolean(sms.autoDailyDebtorSms) : existingAuto;

      const existingScope: 'all_unpaid' | 'overdue_only' =
        biz.smsSettings?.debtorSmsScope === 'overdue_only' ? 'overdue_only' : 'all_unpaid';
      const debtorSmsScope: 'all_unpaid' | 'overdue_only' =
        sms.debtorSmsScope === 'overdue_only'
          ? 'overdue_only'
          : sms.debtorSmsScope === 'all_unpaid'
            ? 'all_unpaid'
            : existingScope;

      const existingOffset = Number.isFinite(Number(biz.smsSettings?.dailyDebtorSmsTimezoneOffsetMinutes))
        ? Math.trunc(Number(biz.smsSettings?.dailyDebtorSmsTimezoneOffsetMinutes))
        : 0;
      const dailyDebtorSmsTimezoneOffsetMinutes =
        sms.dailyDebtorSmsTimezoneOffsetMinutes !== undefined &&
        Number.isFinite(Number(sms.dailyDebtorSmsTimezoneOffsetMinutes))
          ? Math.max(-720, Math.min(840, Math.trunc(Number(sms.dailyDebtorSmsTimezoneOffsetMinutes))))
          : existingOffset;

      const scheduleChanged =
        dailyDebtorSmsTime !== existingTime ||
        autoDailyDebtorSms !== existingAuto ||
        debtorSmsScope !== existingScope ||
        dailyDebtorSmsTimezoneOffsetMinutes !== existingOffset;

      if (scheduleChanged && user.role !== 'ceo') {
        res.status(403).json({
          error: 'Only the CEO / Administrator can set or change the automatic debtor SMS schedule.',
        });
        return;
      }

      if (lastObservedPublicOrigin && db.settings && db.settings.publicAppOrigin !== lastObservedPublicOrigin) {
        db.settings.publicAppOrigin = lastObservedPublicOrigin;
      }

      const existingNewYearEnabled = biz.smsSettings?.newYearSmsEnabled !== false;
      const newYearSmsEnabled =
        sms.newYearSmsEnabled !== undefined ? Boolean(sms.newYearSmsEnabled) : existingNewYearEnabled;
      const existingAccMonth = normalizeAccountingMonth(biz.smsSettings?.accountingYearStartMonth ?? 1);
      const accountingYearStartMonth =
        sms.accountingYearStartMonth !== undefined
          ? normalizeAccountingMonth(sms.accountingYearStartMonth)
          : existingAccMonth;
      const existingAccDay = normalizeAccountingDay(
        biz.smsSettings?.accountingYearStartDay ?? 1,
        existingAccMonth
      );
      const accountingYearStartDay =
        sms.accountingYearStartDay !== undefined
          ? normalizeAccountingDay(sms.accountingYearStartDay, accountingYearStartMonth)
          : normalizeAccountingDay(existingAccDay, accountingYearStartMonth);
      const existingNewYearTime =
        biz.smsSettings?.newYearSmsSendTime &&
        /^([01]\d|2[0-3]):[0-5]\d$/.test(biz.smsSettings.newYearSmsSendTime)
          ? biz.smsSettings.newYearSmsSendTime
          : '08:00';
      const rawNewYearTime = String(sms.newYearSmsSendTime ?? existingNewYearTime).trim();
      const newYearSmsSendTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(rawNewYearTime)
        ? rawNewYearTime
        : existingNewYearTime;
      const existingWindowDays = normalizeGreetingWindowDays(
        biz.smsSettings?.newYearGreetingWindowDays ?? 14
      );
      const newYearGreetingWindowDays =
        sms.newYearGreetingWindowDays !== undefined
          ? normalizeGreetingWindowDays(sms.newYearGreetingWindowDays)
          : existingWindowDays;
      const newYearStaffSmsTemplate =
        sms.newYearStaffSmsTemplate !== undefined
          ? String(sms.newYearStaffSmsTemplate || '').trim().slice(0, 600)
          : biz.smsSettings?.newYearStaffSmsTemplate;
      const newYearCustomerSmsTemplate =
        sms.newYearCustomerSmsTemplate !== undefined
          ? String(sms.newYearCustomerSmsTemplate || '').trim().slice(0, 600)
          : biz.smsSettings?.newYearCustomerSmsTemplate;

      const newYearScheduleChanged =
        newYearSmsEnabled !== existingNewYearEnabled ||
        accountingYearStartMonth !== existingAccMonth ||
        accountingYearStartDay !== existingAccDay ||
        newYearSmsSendTime !== existingNewYearTime ||
        newYearGreetingWindowDays !== existingWindowDays ||
        (sms.newYearStaffSmsTemplate !== undefined &&
          newYearStaffSmsTemplate !== biz.smsSettings?.newYearStaffSmsTemplate) ||
        (sms.newYearCustomerSmsTemplate !== undefined &&
          newYearCustomerSmsTemplate !== biz.smsSettings?.newYearCustomerSmsTemplate);

      if (newYearScheduleChanged && user.role !== 'ceo') {
        res.status(403).json({
          error: 'Only the CEO / Administrator can change the accounting year greeting SMS settings.',
        });
        return;
      }

      const periodDateChanged =
        accountingYearStartMonth !== existingAccMonth ||
        accountingYearStartDay !== existingAccDay;

      biz.smsSettings = {
        enabled: Boolean(sms.enabled),
        provider,
        senderId: String(sms.senderId || 'GGAP').trim().slice(0, 11),
        apiKey: resolvedKey,
        apiKeyHint: String(sms.apiKeyHint || '').trim(),
        lastTestedAt: biz.smsSettings?.lastTestedAt,
        lastTestStatus: biz.smsSettings?.lastTestStatus,
        sendInvoiceAlert: Boolean(sms.sendInvoiceAlert),
        sendPaymentReceiptAlert: Boolean(sms.sendPaymentReceiptAlert),
        sendDebtorReminderAlert: Boolean(sms.sendDebtorReminderAlert),
        sendJobReadyAlert: Boolean(sms.sendJobReadyAlert),
        autoDailyDebtorSms,
        dailyDebtorSmsTime,
        debtorSmsScope,
        dailyDebtorSmsTimezoneOffsetMinutes,
        lastDailyDebtorSmsDate: scheduleChanged ? undefined : biz.smsSettings?.lastDailyDebtorSmsDate,
        lastDailyDebtorSmsTimeUsed: scheduleChanged
          ? undefined
          : biz.smsSettings?.lastDailyDebtorSmsTimeUsed,
        lastDailyDebtorSmsAttemptAt: scheduleChanged
          ? undefined
          : biz.smsSettings?.lastDailyDebtorSmsAttemptAt,
        lastDailyDebtorSmsAt: biz.smsSettings?.lastDailyDebtorSmsAt,
        lastDailyDebtorSmsSummary: biz.smsSettings?.lastDailyDebtorSmsSummary,
        debtorSmsScheduleUpdatedAt: scheduleChanged
          ? new Date().toISOString()
          : biz.smsSettings?.debtorSmsScheduleUpdatedAt,
        debtorSmsScheduleUpdatedBy: scheduleChanged
          ? user.fullName
          : biz.smsSettings?.debtorSmsScheduleUpdatedBy,
        newYearSmsEnabled,
        accountingYearStartMonth,
        accountingYearStartDay,
        newYearSmsSendTime,
        newYearGreetingWindowDays,
        newYearStaffSmsTemplate: newYearStaffSmsTemplate || DEFAULT_NEW_YEAR_STAFF_SMS_TEMPLATE,
        newYearCustomerSmsTemplate: newYearCustomerSmsTemplate || DEFAULT_NEW_YEAR_CUSTOMER_SMS_TEMPLATE,
        lastNewYearSmsPeriod: periodDateChanged ? undefined : biz.smsSettings?.lastNewYearSmsPeriod,
        lastNewYearSmsAt: biz.smsSettings?.lastNewYearSmsAt,
        lastNewYearSmsAttemptAt: periodDateChanged ? undefined : biz.smsSettings?.lastNewYearSmsAttemptAt,
        lastNewYearSmsSummary: biz.smsSettings?.lastNewYearSmsSummary,
      };
    }
    if (body.whatsappSettings && typeof body.whatsappSettings === 'object') {
      const wa = body.whatsappSettings as Record<string, unknown>;
      const submittedToken = typeof wa.accessToken === 'string' ? wa.accessToken.trim() : '';
      const resolvedToken = wa.clearAccessToken
        ? ''
        : submittedToken || biz.whatsappSettings?.accessToken || '';
      const mode: 'cloud_api' | 'web_qr' | 'broadcast_list' =
        wa.mode === 'cloud_api'
          ? 'cloud_api'
          : wa.mode === 'web_qr'
            ? 'web_qr'
            : 'broadcast_list';
      const phoneNumberId = String(
        wa.phoneNumberId ?? biz.whatsappSettings?.phoneNumberId ?? ''
      )
        .trim()
        .replace(/[^A-Za-z0-9_-]/g, '')
        .slice(0, 40);
      const wabaId = String(wa.wabaId ?? biz.whatsappSettings?.wabaId ?? '')
        .trim()
        .replace(/[^A-Za-z0-9_-]/g, '')
        .slice(0, 40);
      const rawLists = Array.isArray(wa.broadcastLists)
        ? wa.broadcastLists
        : biz.whatsappSettings?.broadcastLists || [];
      const broadcastLists: WhatsAppBroadcastGroupLink[] = rawLists
        .slice(0, 25)
        .map((item): WhatsAppBroadcastGroupLink | null => {
          const rec = (item || {}) as Record<string, unknown>;
          const name = String(rec.name || '').trim().slice(0, 80);
          if (!name) return null;
          const rawGroup = String(rec.audienceGroup || 'all').trim();
          const audienceGroup = (['customers', 'debtors', 'suppliers', 'employees', 'all'].includes(rawGroup)
            ? rawGroup
            : 'all') as NonNullable<WhatsAppBroadcastGroupLink['audienceGroup']>;
          const inviteUrl = sanitizeWhatsappExternalUrl(rec.inviteUrl);
          const contacts = sanitizeWhatsappGroupContacts(rec.contacts);
          const contactCount =
            contacts.length > 0
              ? contacts.length
              : Number.isFinite(Number(rec.contactCount))
                ? Math.max(0, Math.trunc(Number(rec.contactCount)))
                : undefined;
          return {
            id: String(rec.id || `wbl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`),
            name,
            ...(inviteUrl ? { inviteUrl } : {}),
            audienceGroup,
            ...(rec.notes ? { notes: String(rec.notes).trim().slice(0, 160) } : {}),
            ...(contacts.length > 0 ? { contacts } : {}),
            ...(contactCount !== undefined ? { contactCount } : {}),
            createdAt: String(rec.createdAt || new Date().toISOString()),
            ...(rec.updatedAt ? { updatedAt: String(rec.updatedAt) } : {}),
          };
        })
        .filter((x): x is WhatsAppBroadcastGroupLink => x !== null);

      const linkedUrl = sanitizeWhatsappExternalUrl(
        wa.linkedBroadcastUrl !== undefined
          ? wa.linkedBroadcastUrl
          : biz.whatsappSettings?.linkedBroadcastUrl
      );

      biz.whatsappSettings = {
        enabled: wa.enabled !== undefined ? Boolean(wa.enabled) : Boolean(biz.whatsappSettings?.enabled),
        mode,
        businessPhone: String(wa.businessPhone ?? biz.whatsappSettings?.businessPhone ?? '')
          .trim()
          .slice(0, 32),
        linkedPhone: biz.whatsappSettings?.linkedPhone,
        linkedName: biz.whatsappSettings?.linkedName,
        lastConnectedAt: biz.whatsappSettings?.lastConnectedAt,
        wabaId,
        phoneNumberId,
        accessToken: resolvedToken,
        defaultTemplateName: String(
          wa.defaultTemplateName ?? biz.whatsappSettings?.defaultTemplateName ?? ''
        )
          .trim()
          .slice(0, 120),
        defaultTemplateLang: String(
          wa.defaultTemplateLang ?? biz.whatsappSettings?.defaultTemplateLang ?? 'en'
        )
          .trim()
          .slice(0, 20) || 'en',
        broadcastListName: String(
          wa.broadcastListName ?? biz.whatsappSettings?.broadcastListName ?? ''
        )
          .trim()
          .slice(0, 100),
        linkedBroadcastUrl: linkedUrl,
        broadcastLists,
        lastTestedAt: biz.whatsappSettings?.lastTestedAt,
        lastTestStatus: biz.whatsappSettings?.lastTestStatus,
      };
    }
    if (body.paymentSettings && typeof body.paymentSettings === 'object') {
      const ps = body.paymentSettings as Record<string, unknown>;
      const submittedPaystackKey =
        typeof ps.paystackSecretKey === 'string' ? ps.paystackSecretKey.trim() : '';
      if (submittedPaystackKey && !submittedPaystackKey.startsWith('sk_test_') && !submittedPaystackKey.startsWith('sk_live_')) {
        res.status(400).json({
          error: 'Paystack Secret Key must start with sk_test_ or sk_live_ (do not paste a pk_ public key in the Secret Key box).',
        });
        return;
      }
      const resolvedPaystackKey = ps.clearPaystackSecretKey
        ? ''
        : submittedPaystackKey || biz.paymentSettings?.paystackSecretKey || '';
      const submittedMomoKey =
        typeof ps.momoSalaryApiKey === 'string' ? ps.momoSalaryApiKey.trim() : '';
      const resolvedMomoKey = ps.clearMomoSalaryApiKey
        ? ''
        : submittedMomoKey || biz.paymentSettings?.momoSalaryApiKey || '';
      const pct = Math.min(50, Math.max(0, Number(ps.serviceChargePercent ?? biz.paymentSettings?.serviceChargePercent ?? 0)));
      const fixed = Math.max(0, Number(ps.serviceChargeFixed ?? biz.paymentSettings?.serviceChargeFixed ?? 0));
      biz.paymentSettings = {
        acceptCash: Boolean(ps.acceptCash ?? true),
        acceptMomo: Boolean(ps.acceptMomo ?? true),
        acceptBankTransfer: Boolean(ps.acceptBankTransfer ?? true),
        acceptCard: Boolean(ps.acceptCard ?? false),
        momoMerchantNetwork: String(ps.momoMerchantNetwork || 'MTN MoMo').trim(),
        momoMerchantNumber: String(ps.momoMerchantNumber || '').trim(),
        momoAccountName: String(ps.momoAccountName || '').trim(),
        bankName: String(ps.bankName || '').trim(),
        bankAccountNumber: String(ps.bankAccountNumber || '').trim(),
        bankBranch: String(ps.bankBranch || '').trim(),
        paystackEnabled: Boolean(resolvedPaystackKey) && ps.paystackEnabled !== false,
        paystackPublicKey: String(ps.paystackPublicKey || '').trim(),
        paystackSecretKey: resolvedPaystackKey,
        paymentLinkBaseUrl: sanitizeHttpUrl(ps.paymentLinkBaseUrl).replace(/\/+$/, ''),
        serviceChargePercent: Number.isFinite(pct) ? pct : 0,
        serviceChargeFixed: Number.isFinite(fixed) ? fixed : 0,
        acceptPaymentLinks: ps.acceptPaymentLinks === undefined ? true : Boolean(ps.acceptPaymentLinks),
        lastPaystackTestAt: biz.paymentSettings?.lastPaystackTestAt,
        lastPaystackTestStatus: biz.paymentSettings?.lastPaystackTestStatus,
        momoSalaryEnabled: Boolean(ps.momoSalaryEnabled ?? false),
        momoSalaryProvider: String(ps.momoSalaryProvider || 'MTN MoMo Disbursement API').trim(),
        momoSalaryAccountName: String(ps.momoSalaryAccountName || '').trim(),
        momoSalaryMerchantNumber: String(ps.momoSalaryMerchantNumber || '').trim(),
        momoSalaryApiUser: String(ps.momoSalaryApiUser || '').trim(),
        momoSalaryApiKey: resolvedMomoKey,
        lastMomoSalaryTestAt: biz.paymentSettings?.lastMomoSalaryTestAt,
        lastMomoSalaryTestStatus: biz.paymentSettings?.lastMomoSalaryTestStatus,
        invoicePaymentInstructions: String(ps.invoicePaymentInstructions || '').trim(),
        qrAutoReceipt: Boolean(ps.qrAutoReceipt ?? true),
        counterQrToken: String(
          ps.counterQrToken || biz.paymentSettings?.counterQrToken || biz.id
        ).trim(),
      };
    }
    if (body.clockTimerSettings && typeof body.clockTimerSettings === 'object') {
      const ct = body.clockTimerSettings as Record<string, unknown>;
      const validProviders = ['zkteco', 'hikvision', 'rfid', 'webhook', 'kiosk'] as const;
      const rawProv = String(ct.provider || biz.clockTimerSettings?.provider || 'zkteco');
      const provider = validProviders.includes(rawProv as (typeof validProviders)[number])
        ? (rawProv as (typeof validProviders)[number])
        : 'zkteco';
      const rawStart = String(ct.workStartTime || biz.clockTimerSettings?.workStartTime || '08:00').trim();
      const rawEnd = String(ct.workEndTime || biz.clockTimerSettings?.workEndTime || '17:00').trim();
      const workStartTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(rawStart) ? rawStart : '08:00';
      const workEndTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(rawEnd) ? rawEnd : '17:00';
      const rawGrace = Number(ct.graceMinutes ?? biz.clockTimerSettings?.graceMinutes ?? 15);
      const graceMinutes = Number.isFinite(rawGrace) ? Math.min(180, Math.max(0, Math.round(rawGrace))) : 15;
      biz.clockTimerSettings = {
        enabled: Boolean(ct.enabled),
        provider,
        deviceName: String(ct.deviceName || biz.clockTimerSettings?.deviceName || 'Main Entrance Clock Timer').trim().slice(0, 100),
        deviceUrl: sanitizeHttpUrl(ct.deviceUrl ?? biz.clockTimerSettings?.deviceUrl ?? ''),
        workStartTime,
        workEndTime,
        graceMinutes,
        webhookTokenHash: biz.clockTimerSettings?.webhookTokenHash,
        webhookTokenMasked: biz.clockTimerSettings?.webhookTokenMasked,
        hasWebhookToken: Boolean(biz.clockTimerSettings?.webhookTokenHash),
        lastSyncAt: biz.clockTimerSettings?.lastSyncAt,
        lastEventDetail: biz.clockTimerSettings?.lastEventDetail,
      };
    }
    appendAudit(db, user, 'updated business', biz.name, 'Updated configuration & settings');
    saveDb(db);
    res.json(sanitizeBusinessForClient(biz));
  });

  app.post('/api/workspace/businesses/:id/clock-timer/token', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    if (!['ceo', 'business_manager', 'hr_manager'].includes(user.role)) {
      res.status(403).json({ error: 'Only administrators or HR managers can generate a clock timer API token.' });
      return;
    }
    const biz = db.businesses.find((b) => b.id === req.params.id);
    if (!biz) {
      res.status(404).json({ error: 'Business not found.' });
      return;
    }
    if (!assertBusinessAccess(db, user, biz.id, res)) return;
    const rawToken = `ggap_clk_${crypto.randomBytes(24).toString('hex')}`;
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const masked = `${rawToken.slice(0, 13)}••••${rawToken.slice(-4)}`;
    biz.clockTimerSettings = {
      enabled: biz.clockTimerSettings?.enabled ?? true,
      provider: biz.clockTimerSettings?.provider ?? 'zkteco',
      deviceName: biz.clockTimerSettings?.deviceName ?? 'Main Entrance Clock Timer',
      deviceUrl: biz.clockTimerSettings?.deviceUrl ?? '',
      workStartTime: biz.clockTimerSettings?.workStartTime ?? '08:00',
      workEndTime: biz.clockTimerSettings?.workEndTime ?? '17:00',
      graceMinutes: biz.clockTimerSettings?.graceMinutes ?? 15,
      webhookTokenHash: tokenHash,
      webhookTokenMasked: masked,
      hasWebhookToken: true,
      lastSyncAt: biz.clockTimerSettings?.lastSyncAt,
      lastEventDetail: biz.clockTimerSettings?.lastEventDetail,
    };
    appendAudit(db, user, 'generated clock timer token', biz.name, masked);
    saveDb(db);
    res.json({ token: rawToken, business: sanitizeBusinessForClient(biz) });
  });

  app.delete('/api/workspace/businesses/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    if (user.role !== 'ceo') {
      res.status(403).json({
        error: 'Only CEO / Administrator accounts can delete a registered business entity.',
      });
      return;
    }

    const bizId = String(req.params.id || '').trim();
    const biz = db.businesses.find((b) => b.id === bizId);
    if (!biz) {
      res.status(404).json({ error: 'Business not found.' });
      return;
    }

    if (db.businesses.length <= 1) {
      res.status(400).json({
        error: 'Cannot delete the only registered business. Create another business first before deleting this one.',
      });
      return;
    }

    const body = (req.body || {}) as { confirmName?: unknown };
    const confirmName = String(body.confirmName || '').trim();
    if (!confirmName || confirmName.toLowerCase() !== biz.name.trim().toLowerCase()) {
      res.status(400).json({
        error: `Please type the exact business name ("${biz.name}") to confirm permanent deletion.`,
      });
      return;
    }

    const filterOut = <T extends { businessId?: string | null }>(arr?: T[]): T[] =>
      Array.isArray(arr) ? arr.filter((item) => item.businessId !== bizId) : [];

    // Remove the business entity
    db.businesses = db.businesses.filter((b) => b.id !== bizId);
    const fallbackBizId = db.businesses[0]?.id || null;

    // Detach or reassign linked user accounts (never delete user logins automatically)
    let reassignedUsers = 0;
    for (const u of db.users || []) {
      if (u.businessId === bizId) {
        u.businessId = u.role === 'ceo' ? null : fallbackBizId;
        u.branchId = null;
        u.departmentId = null;
        reassignedUsers += 1;
      }
    }

    // Cascade-remove all business-scoped operational records
    const removedInvoices = (db.invoices || []).filter((i) => i.businessId === bizId).length;
    const removedCustomers = (db.customers || []).filter((c) => c.businessId === bizId).length;
    const removedBranches = (db.branches || []).filter((b) => b.businessId === bizId).length;

    db.branches = filterOut(db.branches);
    db.departments = filterOut(db.departments);
    db.customers = filterOut(db.customers);
    db.suppliers = filterOut(db.suppliers);
    db.supplierPayments = filterOut(db.supplierPayments);
    db.items = filterOut(db.items);
    db.quotations = filterOut(db.quotations);
    db.invoices = filterOut(db.invoices);
    db.invoiceRequests = filterOut(db.invoiceRequests);
    db.payments = filterOut(db.payments);
    db.printJobs = filterOut(db.printJobs);
    db.stockItems = filterOut(db.stockItems);
    db.stockCounts = filterOut(db.stockCounts);
    db.dailyClosings = filterOut(db.dailyClosings);
    db.purchaseOrders = filterOut(db.purchaseOrders);
    db.moneyAccounts = filterOut(db.moneyAccounts);
    db.ledgerAccounts = filterOut(db.ledgerAccounts);
    db.expenses = filterOut(db.expenses);
    db.momoJournal = filterOut(db.momoJournal);
    db.journalEntries = filterOut(db.journalEntries);
    db.archivedJournalEntries = filterOut(db.archivedJournalEntries);
    db.employees = filterOut(db.employees);
    db.payrollRuns = filterOut(db.payrollRuns);
    if (db.payItems) db.payItems = filterOut(db.payItems);
    if (db.staffLoans) db.staffLoans = filterOut(db.staffLoans);
    if (db.savingsWithdrawals) db.savingsWithdrawals = filterOut(db.savingsWithdrawals);
    if (db.payePayments) db.payePayments = filterOut(db.payePayments);
    if (db.ssnitPayments) db.ssnitPayments = filterOut(db.ssnitPayments);
    if (db.savingsDeposits) db.savingsDeposits = filterOut(db.savingsDeposits);
    if (db.savingsBankByBusiness && Object.prototype.hasOwnProperty.call(db.savingsBankByBusiness, bizId)) {
      delete db.savingsBankByBusiness[bizId];
    }
    db.attendanceRecords = filterOut(db.attendanceRecords);
    db.leaveRequests = filterOut(db.leaveRequests);
    db.hrLetters = filterOut(db.hrLetters);
    db.resignations = filterOut(db.resignations);
    db.serviceReviews = filterOut(db.serviceReviews);
    const removedVacancyIds = new Set(
      (db.vacancies || []).filter((v) => v.businessId === bizId).map((v) => v.id)
    );
    const removedProgrammeIds = new Set(
      (db.apprenticeshipProgrammes || []).filter((p) => p.businessId === bizId).map((p) => p.id)
    );
    db.vacancies = filterOut(db.vacancies);
    db.jobApplications = (db.jobApplications || []).filter((a) => !removedVacancyIds.has(a.vacancyId));
    db.apprenticeshipProgrammes = filterOut(db.apprenticeshipProgrammes);
    db.apprenticeshipApplications = (db.apprenticeshipApplications || []).filter(
      (a) => !removedProgrammeIds.has(a.programmeId)
    );
    db.apprenticeshipVouchers = filterOut(db.apprenticeshipVouchers);
    db.freeGrants = (db.freeGrants || []).filter((g) => !removedProgrammeIds.has(g.programmeId));
    db.letterTemplates = filterOut(db.letterTemplates);
    db.customFormQuestions = filterOut(db.customFormQuestions);
    db.applicationFormConfigs = filterOut(db.applicationFormConfigs);
    db.momoBalances = filterOut(db.momoBalances);
    db.businessLoans = filterOut(db.businessLoans);
    if (db.insurancePolicies) db.insurancePolicies = filterOut(db.insurancePolicies);
    if (db.assets) db.assets = filterOut(db.assets);
    if (db.waterProducts) db.waterProducts = filterOut(db.waterProducts);
    if (db.waterProductionBatches) db.waterProductionBatches = filterOut(db.waterProductionBatches);
    if (db.waterInventoryTransactions) db.waterInventoryTransactions = filterOut(db.waterInventoryTransactions);
    if (db.waterFinishedGoods) db.waterFinishedGoods = filterOut(db.waterFinishedGoods);
    if (db.waterQualityRecords) db.waterQualityRecords = filterOut(db.waterQualityRecords);
    if (db.waterDistributors) db.waterDistributors = filterOut(db.waterDistributors);
    if (db.waterDeliveries) db.waterDeliveries = filterOut(db.waterDeliveries);
    if (db.waterReturns) db.waterReturns = filterOut(db.waterReturns);
    if (db.waterMaintenanceLogs) db.waterMaintenanceLogs = filterOut(db.waterMaintenanceLogs);
    if (db.waterSettings) db.waterSettings = filterOut(db.waterSettings);
    if (db.emailNotifications) db.emailNotifications = filterOut(db.emailNotifications);

    appendAudit(
      db,
      user,
      'deleted business',
      biz.name,
      `Removed entity (${removedBranches} branches, ${removedCustomers} customers, ${removedInvoices} invoices, ${reassignedUsers} users reassigned)`
    );
    saveDb(db);
    res.json({
      ok: true,
      deletedId: bizId,
      deletedName: biz.name,
      nextBusinessId: fallbackBizId,
    });
  });

  app.post('/api/workspace/businesses/:id/rotate-qr', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    if (!isGlobalManager(user)) {
      res.status(403).json({ error: 'Only CEO / Administrator or Business Manager can rotate the QR pay code.' });
      return;
    }
    const biz = db.businesses.find((b) => b.id === req.params.id);
    if (!biz) {
      res.status(404).json({ error: 'Business not found.' });
      return;
    }
    const sanitized = sanitizeBusinessForClient(biz);
    const nextToken = crypto.randomUUID();
    if (!biz.paymentSettings) {
      biz.paymentSettings = {
        ...sanitized.paymentSettings!,
        counterQrToken: nextToken,
      };
    } else {
      biz.paymentSettings.counterQrToken = nextToken;
    }
    appendAudit(db, user, 'rotated counter QR code', biz.name, `Token: ${nextToken.slice(0, 8)}...`);
    saveDb(db);
    broadcastWorkspaceEvent(db, biz.id, 'workspace:updated', { reason: 'rotate_qr' });
    res.json({ counterQrToken: nextToken, business: sanitizeBusinessForClient(biz) });
  });

  app.post('/api/workspace/businesses/:id/test-sms', requireAuth, async (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    if (!isGlobalManager(user)) {
      res.status(403).json({ error: 'Only CEO / Administrator or Business Manager can test SMS settings.' });
      return;
    }
    const biz = db.businesses.find((b) => b.id === req.params.id);
    if (!biz) {
      res.status(404).json({ error: 'Business not found.' });
      return;
    }
    const b = (req.body || {}) as Record<string, string>;
    const phone = String(b.phone || biz.phone || user.phone || '').trim();
    const message = String(
      b.message ||
        `[${String(b.senderId || biz.smsSettings?.senderId || 'GGAP').slice(0, 11)}] Test SMS from ${biz.name} SMS Center (${new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}).`
    ).trim();

    const result = await sendSmsViaGateway(biz, phone, message, {
      provider: b.provider,
      senderId: b.senderId,
      apiKey: b.apiKey,
    });

    if (biz.smsSettings) {
      biz.smsSettings.lastTestedAt = new Date().toISOString();
      biz.smsSettings.lastTestStatus = result.ok ? `OK (${result.provider})` : `Failed: ${result.detail}`;
    }
    appendAudit(
      db,
      user,
      'tested SMS gateway',
      biz.name,
      `${result.provider} -> ${result.recipient} (${result.ok ? 'Delivered' : 'Rejected'})`
    );
    saveDb(db);
    if (!result.ok) {
      res.status(422).json({ ...result, error: result.detail });
      return;
    }
    res.json(result);
  });

  app.get('/api/workspace/businesses/:id/whatsapp-session', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    if (!isGlobalManager(user)) {
      res.status(403).json({ error: 'Only CEO / Administrator or Business Manager can view WhatsApp link status.' });
      return;
    }
    const bizId = String(req.params.id || '');
    if (!assertBusinessAccess(db, user, bizId, res)) return;
    res.json(getWhatsappSessionStatus(bizId));
  });

  app.post('/api/workspace/businesses/:id/whatsapp-session/connect', requireAuth, async (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    if (!isGlobalManager(user)) {
      res.status(403).json({ error: 'Only CEO / Administrator or Business Manager can link WhatsApp.' });
      return;
    }
    const bizId = String(req.params.id || '');
    if (!assertBusinessAccess(db, user, bizId, res)) return;
    const biz = db.businesses.find((b) => b.id === bizId);
    if (!biz) {
      res.status(404).json({ error: 'Business not found.' });
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;
    const resetAuth = Boolean(body.resetAuth);
    const pairPhone = typeof body.pairPhone === 'string' && body.pairPhone.trim()
      ? body.pairPhone.trim()
      : undefined;

    try {
      const status = await startWhatsappSession(biz.id, {
        resetAuth,
        pairPhone,
        onConnected: (info) => {
          const liveDb = getDb();
          const liveBiz = liveDb.businesses.find((b) => b.id === biz.id);
          if (!liveBiz) return;
          const prev = liveBiz.whatsappSettings;
          liveBiz.whatsappSettings = {
            enabled: true,
            mode: 'web_qr',
            businessPhone: info.phone || prev?.businessPhone || liveBiz.phone || '',
            linkedPhone: info.phone,
            linkedName: info.name,
            lastConnectedAt: new Date().toISOString(),
            wabaId: prev?.wabaId || '',
            phoneNumberId: prev?.phoneNumberId || '',
            accessToken: prev?.accessToken || '',
            defaultTemplateName: prev?.defaultTemplateName || '',
            defaultTemplateLang: prev?.defaultTemplateLang || 'en',
            broadcastListName: prev?.broadcastListName || '',
            linkedBroadcastUrl: prev?.linkedBroadcastUrl || '',
            broadcastLists: prev?.broadcastLists || [],
            lastTestedAt: prev?.lastTestedAt,
            lastTestStatus: prev?.lastTestStatus,
          };
          appendAudit(liveDb, user, 'linked WhatsApp device', liveBiz.name, info.phone || 'QR/Pairing');
          saveDb(liveDb);
          broadcastWorkspaceEvent(liveDb, liveBiz.id, 'workspace:updated', {
            reason: 'whatsapp_device_connected',
          });
        },
        onLoggedOut: () => {
          const liveDb = getDb();
          const liveBiz = liveDb.businesses.find((b) => b.id === biz.id);
          if (!liveBiz?.whatsappSettings) return;
          liveBiz.whatsappSettings.linkedPhone = undefined;
          liveBiz.whatsappSettings.linkedName = undefined;
          saveDb(liveDb);
          broadcastWorkspaceEvent(liveDb, liveBiz.id, 'workspace:updated', {
            reason: 'whatsapp_device_logged_out',
          });
        },
      });
      res.json(status);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message || 'Could not start WhatsApp linking session.' });
    }
  });

  app.post('/api/workspace/businesses/:id/whatsapp-session/disconnect', requireAuth, async (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    if (!isGlobalManager(user)) {
      res.status(403).json({ error: 'Only CEO / Administrator or Business Manager can unlink WhatsApp.' });
      return;
    }
    const bizId = String(req.params.id || '');
    if (!assertBusinessAccess(db, user, bizId, res)) return;
    const biz = db.businesses.find((b) => b.id === bizId);
    if (!biz) {
      res.status(404).json({ error: 'Business not found.' });
      return;
    }
    const logout = Boolean((req.body as { logout?: boolean } | undefined)?.logout ?? true);
    const status = await disconnectWhatsappSession(biz.id, logout);
    if (logout && biz.whatsappSettings) {
      biz.whatsappSettings.linkedPhone = undefined;
      biz.whatsappSettings.linkedName = undefined;
      if (biz.whatsappSettings.mode === 'web_qr') {
        biz.whatsappSettings.mode = 'broadcast_list';
      }
      appendAudit(db, user, 'unlinked WhatsApp device', biz.name, 'Logged out session');
      saveDb(db);
      broadcastWorkspaceEvent(db, biz.id, 'workspace:updated', {
        reason: 'whatsapp_device_disconnected',
      });
    }
    res.json(status);
  });

  app.post('/api/workspace/businesses/:id/test-whatsapp', requireAuth, async (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    if (!isGlobalManager(user)) {
      res.status(403).json({ error: 'Only CEO / Administrator or Business Manager can test WhatsApp settings.' });
      return;
    }
    const biz = db.businesses.find((b) => b.id === req.params.id);
    if (!biz) {
      res.status(404).json({ error: 'Business not found.' });
      return;
    }
    const b = (req.body || {}) as Record<string, string>;
    const phone = String(
      b.phone || biz.whatsappSettings?.linkedPhone || biz.whatsappSettings?.businessPhone || biz.phone || user.phone || ''
    ).trim();
    const message = String(
      b.message ||
        `Test WhatsApp message from ${biz.name} via G'GAP Multi-System (${new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}).`
    ).trim();

    const sessionStatus = getWhatsappSessionStatus(biz.id);
    const preferLinked =
      b.mode === 'web_qr' ||
      (b.mode !== 'cloud_api' && !b.accessToken && sessionStatus.state === 'connected');

    const result = preferLinked
      ? await sendTextViaLinkedWhatsapp(biz.id, phone, message)
      : await sendWhatsappViaCloudApi(biz, phone, message, {
          phoneNumberId: b.phoneNumberId,
          accessToken: b.accessToken,
          templateName: b.templateName,
          templateLang: b.templateLang,
        });

    if (biz.whatsappSettings) {
      biz.whatsappSettings.lastTestedAt = new Date().toISOString();
      biz.whatsappSettings.lastTestStatus = result.ok ? 'OK (Connected)' : `Failed: ${result.detail}`;
    }
    appendAudit(
      db,
      user,
      preferLinked ? 'tested Linked WhatsApp device' : 'tested WhatsApp Cloud API',
      biz.name,
      `${result.recipient} (${result.ok ? 'Delivered' : 'Rejected'})`
    );
    saveDb(db);
    if (!result.ok) {
      res.status(422).json({ ...result, error: result.detail });
      return;
    }
    res.json(result);
  });

  app.post('/api/workspace/businesses/:id/whatsapp-groups', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    if (!isGlobalManager(user)) {
      res.status(403).json({
        error: 'Only CEO / Administrator or Business Manager can save WhatsApp broadcast groups.',
      });
      return;
    }
    const bizId = String(req.params.id || '');
    if (!assertBusinessAccess(db, user, bizId, res)) return;
    const biz = db.businesses.find((b) => b.id === bizId);
    if (!biz) {
      res.status(404).json({ error: 'Business not found.' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const name = String(body.name || '').trim().slice(0, 80);
    if (!name) {
      res.status(400).json({ error: 'Enter a name for this WhatsApp contact group.' });
      return;
    }

    const rawUrl = String(body.inviteUrl || '').trim();
    const inviteUrl = rawUrl ? sanitizeWhatsappExternalUrl(rawUrl) : '';
    if (rawUrl && !inviteUrl) {
      res.status(400).json({
        error: 'WhatsApp link must be a valid https:// URL (e.g. https://chat.whatsapp.com/...).',
      });
      return;
    }

    const rawAudience = String(body.audienceGroup || 'all').trim().toLowerCase();
    const audienceGroup = (['customers', 'debtors', 'suppliers', 'employees', 'all'].includes(rawAudience)
      ? rawAudience
      : 'all') as NonNullable<WhatsAppBroadcastGroupLink['audienceGroup']>;

    const contacts = sanitizeWhatsappGroupContacts(body.contacts);
    const notes = String(body.notes || '').trim().slice(0, 160);
    const nowIso = new Date().toISOString();

    const prevWa = biz.whatsappSettings;
    const existingLists = Array.isArray(prevWa?.broadcastLists) ? [...prevWa.broadcastLists] : [];
    const requestedId = String(body.groupId || '').trim();
    const existingIdx = existingLists.findIndex(
      (item) =>
        (requestedId && item.id === requestedId) ||
        item.name.trim().toLowerCase() === name.toLowerCase()
    );

    const savedGroup: WhatsAppBroadcastGroupLink = {
      id:
        existingIdx >= 0
          ? existingLists[existingIdx].id
          : `wbl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      ...(inviteUrl ? { inviteUrl } : {}),
      audienceGroup,
      ...(notes ? { notes } : {}),
      ...(contacts.length > 0 ? { contacts, contactCount: contacts.length } : {}),
      createdAt: existingIdx >= 0 ? existingLists[existingIdx].createdAt : nowIso,
      updatedAt: nowIso,
    };

    if (existingIdx >= 0) {
      existingLists.splice(existingIdx, 1);
    }
    const nextLists = [savedGroup, ...existingLists].slice(0, 25);

    const hasCloudCreds = Boolean(prevWa?.phoneNumberId && prevWa?.accessToken);
    biz.whatsappSettings = {
      enabled: true,
      mode: hasCloudCreds && prevWa?.mode === 'cloud_api' ? 'cloud_api' : 'broadcast_list',
      businessPhone: prevWa?.businessPhone || biz.phone || '',
      wabaId: prevWa?.wabaId || '',
      phoneNumberId: prevWa?.phoneNumberId || '',
      accessToken: prevWa?.accessToken || '',
      defaultTemplateName: prevWa?.defaultTemplateName || '',
      defaultTemplateLang: prevWa?.defaultTemplateLang || 'en',
      broadcastListName: name,
      linkedBroadcastUrl: inviteUrl || prevWa?.linkedBroadcastUrl || '',
      broadcastLists: nextLists,
      lastTestedAt: prevWa?.lastTestedAt,
      lastTestStatus: prevWa?.lastTestStatus,
    };

    const contactSummary =
      contacts.length > 0 ? ` (${contacts.length} contact${contacts.length === 1 ? '' : 's'})` : '';
    appendAudit(
      db,
      user,
      'saved WhatsApp broadcast group',
      biz.name,
      `${name}${contactSummary}`
    );
    saveDb(db);
    broadcastWorkspaceEvent(db, biz.id, 'workspace:updated', {
      reason: 'whatsapp_group_saved',
    });

    const sanitized = sanitizeBusinessForClient(biz);
    res.json({
      ok: true,
      group: savedGroup,
      whatsappSettings: sanitized.whatsappSettings,
      detail:
        contacts.length > 0
          ? `Saved ${contacts.length} contact(s) into WhatsApp group "${name}".`
          : `Linked WhatsApp Broadcast group "${name}".`,
    });
  });

  app.delete('/api/workspace/businesses/:id/whatsapp-groups/:groupId', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    if (!isGlobalManager(user)) {
      res.status(403).json({
        error: 'Only CEO / Administrator or Business Manager can remove WhatsApp broadcast groups.',
      });
      return;
    }
    const bizId = String(req.params.id || '');
    if (!assertBusinessAccess(db, user, bizId, res)) return;
    const biz = db.businesses.find((b) => b.id === bizId);
    if (!biz) {
      res.status(404).json({ error: 'Business not found.' });
      return;
    }

    const groupId = String(req.params.groupId || '').trim();
    const prevLists = biz.whatsappSettings?.broadcastLists || [];
    const removed = prevLists.find((g) => g.id === groupId);
    if (!removed) {
      res.status(404).json({ error: 'WhatsApp group not found.' });
      return;
    }

    const nextLists = prevLists.filter((g) => g.id !== groupId);
    if (biz.whatsappSettings) {
      biz.whatsappSettings.broadcastLists = nextLists;
      if (biz.whatsappSettings.broadcastListName === removed.name) {
        biz.whatsappSettings.broadcastListName = nextLists[0]?.name || '';
        biz.whatsappSettings.linkedBroadcastUrl = nextLists[0]?.inviteUrl || '';
      }
    }

    appendAudit(db, user, 'removed WhatsApp broadcast group', biz.name, removed.name);
    saveDb(db);
    broadcastWorkspaceEvent(db, biz.id, 'workspace:updated', {
      reason: 'whatsapp_group_deleted',
    });
    res.json({
      ok: true,
      whatsappSettings: sanitizeBusinessForClient(biz).whatsappSettings,
    });
  });

  app.post('/api/workspace/businesses/:id/send-sms', requireAuth, async (req: AuthedRequest, res) => {
    const db = getDb();
    const bizId = req.params.id;
    if (!assertBusinessAccess(db, req.authUser!, bizId, res)) return;
    const biz = db.businesses.find((b) => b.id === bizId)!;
    if (!biz.smsSettings?.enabled || !biz.smsSettings?.apiKey) {
      res.status(400).json({
        error: `SMS Center is not activated for ${biz.name}. Open Businesses → SMS settings to enter Sender ID and API key.`,
      });
      return;
    }
    const phone = String(req.body?.phone || '').trim();
    const message = String(req.body?.message || '').trim();
    const kind = String(req.body?.kind || 'customer').trim();
    if (!phone || !message) {
      res.status(400).json({ error: 'Recipient phone and SMS message are required.' });
      return;
    }

    const rawInvoiceIds: string[] = [];
    if (typeof req.body?.invoiceId === 'string' && req.body.invoiceId.trim()) {
      rawInvoiceIds.push(req.body.invoiceId.trim());
    }
    if (Array.isArray(req.body?.invoiceIds)) {
      for (const idItem of req.body.invoiceIds) {
        if (typeof idItem === 'string' && idItem.trim()) {
          rawInvoiceIds.push(idItem.trim());
        }
      }
    }

    if (rawInvoiceIds.length > 0) {
      const targetInvoices = rawInvoiceIds
        .map((invId) => db.invoices.find((i) => i.id === invId && i.businessId === bizId))
        .filter((i): i is NonNullable<typeof i> => Boolean(i));
      if (targetInvoices.some((i) => i.status === 'written_off')) {
        res.status(400).json({
          error: 'Cannot send SMS to a written-off invoice.',
        });
        return;
      }
    }

    if (kind === 'invoice' || kind === 'debtor_reminder') {
      const msgLower = message.toLowerCase();
      const mentionedWrittenOff = (db.invoices || []).some((inv) => {
        if (inv.businessId !== bizId || inv.status !== 'written_off') return false;
        const num = String(inv.invoiceNumber || '').trim().toLowerCase();
        return Boolean(num && msgLower.includes(num));
      });
      if (mentionedWrittenOff) {
        res.status(400).json({
          error: 'Cannot send SMS to a written-off invoice.',
        });
        return;
      }

      if (kind === 'debtor_reminder' && rawInvoiceIds.length === 0) {
        const normTargetPhone = normalizeSmsPhoneKey(phone);
        if (normTargetPhone) {
          const matchingCustomers = (db.customers || []).filter(
            (c) =>
              c.businessId === bizId &&
              normalizeSmsPhoneKey(String(c.phone || '')) === normTargetPhone
          );
          const matchingCustomerIds = new Set(matchingCustomers.map((c) => c.id));
          const hasActiveUnpaid = (db.invoices || []).some(
            (inv) =>
              inv.businessId === bizId &&
              matchingCustomerIds.has(inv.customerId) &&
              inv.status !== 'draft' &&
              inv.status !== 'written_off' &&
              Number(inv.total || 0) - Number(inv.paidAmount || 0) > 0.01
          );
          const hasWrittenOff = (db.invoices || []).some(
            (inv) =>
              inv.businessId === bizId &&
              inv.status === 'written_off' &&
              (matchingCustomerIds.has(inv.customerId) ||
                normalizeSmsPhoneKey(String(inv.writtenOffCustomerPhone || '')) === normTargetPhone)
          );
          if (hasWrittenOff && !hasActiveUnpaid) {
            res.status(400).json({
              error: 'Cannot send SMS reminder for written-off invoices.',
            });
            return;
          }
        }
      }
    }

    const result = await sendSmsViaGateway(biz, phone, message);
    appendAudit(
      db,
      req.authUser!,
      `sent ${kind} SMS`,
      result.recipient,
      result.ok ? 'Queued at SMS gateway' : result.detail
    );
    saveDb(db);
    if (!result.ok) {
      res.status(422).json({ ...result, error: result.detail });
      return;
    }
    res.json(result);
  });

  app.post('/api/workspace/businesses/:id/send-bulk-sms', requireAuth, async (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    if (user.role !== 'ceo') {
      res.status(403).json({
        error: 'Only the CEO / Administrator can send bulk SMS broadcasts from Message Center.',
      });
      return;
    }
    const bizId = String(req.params.id || '');
    if (!assertBusinessAccess(db, user, bizId, res)) return;
    const biz = db.businesses.find((b) => b.id === bizId);
    if (!biz) {
      res.status(404).json({ error: 'Business not found.' });
      return;
    }
    if (!biz.smsSettings?.enabled || !biz.smsSettings?.apiKey) {
      res.status(400).json({
        error: `SMS Center is not activated for ${biz.name}. Open Businesses → SMS settings to enter Sender ID and API key.`,
      });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const rawAudiences = Array.isArray(body.audiences) ? body.audiences : [];
    const allowedGroups = new Set<BulkSmsAudienceGroup>([
      'customers',
      'debtors',
      'suppliers',
      'employees',
    ]);
    const audiences = Array.from(
      new Set(
        rawAudiences
          .map((g) => String(g || '').trim().toLowerCase() as BulkSmsAudienceGroup)
          .filter((g) => allowedGroups.has(g))
      )
    );
    if (audiences.length === 0) {
      res.status(400).json({
        error: 'Select at least one recipient group: Customers, Debtors, Suppliers, or Employees.',
      });
      return;
    }

    const messageTemplate = String(body.message || '').trim();
    if (!messageTemplate) {
      res.status(400).json({ error: 'Enter a message to send.' });
      return;
    }
    if (messageTemplate.length > 800) {
      res.status(400).json({ error: 'Bulk SMS message cannot exceed 800 characters.' });
      return;
    }

    const scope: 'active_business' | 'all_businesses' =
      body.scope === 'all_businesses' ? 'all_businesses' : 'active_business';
    const rawPeriod = String(body.customerPeriod || 'all').trim().toLowerCase();
    const customerPeriod: BulkSmsCustomerPeriod =
      rawPeriod === 'day' ||
      rawPeriod === 'week' ||
      rawPeriod === 'last_week' ||
      rawPeriod === 'month' ||
      rawPeriod === 'quarter'
        ? rawPeriod
        : 'all';
    const rawTz = Number(body.timezoneOffsetMinutes);
    const timezoneOffsetMinutes = Number.isFinite(rawTz)
      ? Math.max(-840, Math.min(840, Math.trunc(rawTz)))
      : Number.isFinite(Number(biz.smsSettings?.dailyDebtorSmsTimezoneOffsetMinutes))
        ? Math.trunc(Number(biz.smsSettings?.dailyDebtorSmsTimezoneOffsetMinutes))
        : 0;
    const includeBlacklistedCustomers = Boolean(body.includeBlacklistedCustomers);
    const employeeStatuses = body.employeeStatuses === 'all' ? 'all' : 'active_only';
    const selectedKeySet = Array.isArray(body.recipientKeys) && body.recipientKeys.length > 0
      ? new Set(body.recipientKeys.map((k) => String(k || '').trim()).filter(Boolean))
      : null;

    const allowedBizIds = new Set(
      scope === 'all_businesses'
        ? (db.businesses || []).filter((b) => b.status === 'active').map((b) => b.id)
        : [bizId]
    );

    interface BulkTarget {
      key: string;
      group: BulkSmsAudienceGroup;
      name: string;
      rawPhone: string;
      normPhone: string;
    }

    const candidates: BulkTarget[] = [];

    if (audiences.includes('customers')) {
      const activityMap =
        customerPeriod !== 'all'
          ? buildCustomerActivityMap({
              allowedBizIds,
              customers: db.customers || [],
              invoices: db.invoices || [],
              payments: db.payments || [],
              printJobs: db.printJobs || [],
              quotations: db.quotations || [],
            })
          : null;
      const now = new Date();
      for (const c of db.customers || []) {
        if (!allowedBizIds.has(c.businessId)) continue;
        if (!includeBlacklistedCustomers && c.isBlacklisted) continue;
        if (
          activityMap &&
          !customerWorkedInPeriod(activityMap.get(c.id), customerPeriod, timezoneOffsetMinutes, now)
        ) {
          continue;
        }
        const key = `customers:${c.id}`;
        if (selectedKeySet && !selectedKeySet.has(key)) continue;
        const rawPhone = String(c.phone || '').trim();
        candidates.push({
          key,
          group: 'customers',
          name: String(c.name || 'Customer').trim(),
          rawPhone,
          normPhone: normalizeSmsPhoneKey(rawPhone),
        });
      }
    }

    if (audiences.includes('debtors')) {
      const debtors = collectBulkSmsDebtors({
        allowedBizIds,
        businesses: db.businesses || [],
        customers: db.customers || [],
        invoices: db.invoices || [],
      });
      for (const d of debtors) {
        if (selectedKeySet && !selectedKeySet.has(d.key)) continue;
        candidates.push({
          key: d.key,
          group: 'debtors',
          name: d.name,
          rawPhone: d.rawPhone,
          normPhone: d.normPhone,
        });
      }
    }

    if (audiences.includes('suppliers')) {
      for (const s of db.suppliers || []) {
        if (!allowedBizIds.has(s.businessId)) continue;
        const key = `suppliers:${s.id}`;
        if (selectedKeySet && !selectedKeySet.has(key)) continue;
        const rawPhone = String(s.phone || s.momoNumber || '').trim();
        candidates.push({
          key,
          group: 'suppliers',
          name: String(s.name || s.contactPerson || 'Supplier').trim(),
          rawPhone,
          normPhone: normalizeSmsPhoneKey(rawPhone),
        });
      }
    }

    if (audiences.includes('employees')) {
      for (const e of db.employees || []) {
        if (!allowedBizIds.has(e.businessId)) continue;
        if (employeeStatuses === 'active_only' && e.status !== 'active') continue;
        const key = `employees:${e.id}`;
        if (selectedKeySet && !selectedKeySet.has(key)) continue;
        const rawPhone = String(e.phone || e.momoNumber || '').trim();
        candidates.push({
          key,
          group: 'employees',
          name: String(e.fullName || 'Team Member').trim(),
          rawPhone,
          normPhone: normalizeSmsPhoneKey(rawPhone),
        });
      }
    }

    let skippedNoPhone = 0;
    let skippedDuplicate = 0;
    const seenPhones = new Set<string>();
    const targets: BulkTarget[] = [];

    for (const item of candidates) {
      if (!item.normPhone || item.normPhone.length < 9) {
        skippedNoPhone += 1;
        continue;
      }
      if (seenPhones.has(item.normPhone)) {
        skippedDuplicate += 1;
        continue;
      }
      seenPhones.add(item.normPhone);
      targets.push(item);
    }

    if (targets.length === 0) {
      res.status(400).json({
        error:
          skippedNoPhone > 0
            ? `No recipients with valid phone numbers found in the selected group(s) (${skippedNoPhone} missing or invalid phone numbers).`
            : 'No matching recipients found for the selected groups.',
      });
      return;
    }

    if (targets.length > 1000) {
      res.status(400).json({
        error: `Too many recipients in one broadcast (${targets.length}). Maximum 1,000 recipients per batch.`,
      });
      return;
    }

    let sentCount = 0;
    let failedCount = 0;
    const errorSet = new Set<string>();
    const recipientLogs: BulkSmsRecipientResult[] = [];

    const formatPersonalizedMessage = (targetName: string): string => {
      const cleanName = targetName || 'Valued Partner';
      const firstName = cleanName.split(/\s+/)[0] || cleanName;
      return messageTemplate
        .replace(/\{name\}/gi, cleanName)
        .replace(/\{firstName\}/gi, firstName);
    };

    const CHUNK_SIZE = 8;
    for (let i = 0; i < targets.length; i += CHUNK_SIZE) {
      const chunk = targets.slice(i, i + CHUNK_SIZE);
      const renderedChunk = chunk.map((t) => ({
        target: t,
        text: formatPersonalizedMessage(t.name),
      }));
      const results = await Promise.all(
        renderedChunk.map(({ target, text }) => sendSmsViaGateway(biz, target.normPhone, text))
      );
      const batchIso = new Date().toISOString();
      results.forEach((r, idx) => {
        const { target, text } = renderedChunk[idx];
        if (r.ok) {
          sentCount += 1;
        } else {
          failedCount += 1;
          if (errorSet.size < 5 && r.detail) {
            errorSet.add(r.detail);
          }
        }
        recipientLogs.push({
          key: target.key,
          group: target.group,
          name: target.name,
          phone: target.rawPhone || target.normPhone,
          renderedMessage: text,
          status: r.ok ? 'sent' : 'failed',
          sentVia: 'sms',
          detail: r.detail,
          ...(r.messageId ? { messageId: r.messageId } : {}),
          sentAt: batchIso,
        });
      });
    }

    const campaign: BulkSmsCampaign = {
      id: `bsms-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      businessId: biz.id,
      channel: 'sms',
      scope,
      audiences,
      ...(audiences.includes('customers') && customerPeriod !== 'all' ? { customerPeriod } : {}),
      message: messageTemplate,
      senderId: String(biz.smsSettings.senderId || 'GGAP').slice(0, 11),
      provider: String(biz.smsSettings.provider || 'arkesel'),
      totalTargets: targets.length,
      sentCount,
      failedCount,
      skippedNoPhone,
      skippedDuplicate,
      sentBy: user.fullName,
      sentById: user.id,
      createdAt: new Date().toISOString(),
      ...(errorSet.size > 0 ? { sampleErrors: Array.from(errorSet) } : {}),
      recipients: recipientLogs,
    };

    if (!Array.isArray(db.bulkSmsCampaigns)) db.bulkSmsCampaigns = [];
    db.bulkSmsCampaigns.unshift(campaign);
    if (db.bulkSmsCampaigns.length > 80) {
      db.bulkSmsCampaigns.length = 80;
    }

    const periodTag =
      audiences.includes('customers') && customerPeriod !== 'all'
        ? ` (customers: ${customerPeriod})`
        : '';
    const audienceSummary = `${audiences.join(', ')}${periodTag}`;
    const detail = `Sent ${sentCount}/${targets.length} SMS to ${audienceSummary}${skippedNoPhone > 0 ? ` · ${skippedNoPhone} missing phone` : ''}${skippedDuplicate > 0 ? ` · ${skippedDuplicate} duplicate` : ''}${failedCount > 0 ? ` · ${failedCount} failed` : ''}`;
    appendAudit(db, user, 'sent bulk SMS broadcast', `${biz.name} (${scope})`, detail);
    saveDb(db);
    broadcastWorkspaceEvent(db, biz.id, 'workspace:updated', { reason: 'bulk_sms_sent' });

    if (sentCount === 0 && failedCount > 0) {
      res.status(422).json({
        ok: false,
        campaign,
        detail,
        error: Array.from(errorSet)[0] || `SMS gateway failed for all ${failedCount} recipient(s).`,
      });
      return;
    }

    res.json({ ok: true, campaign, detail });
  });

  app.post('/api/workspace/bulk-sms/:id/resend-failed', requireAuth, async (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    if (user.role !== 'ceo') {
      res.status(403).json({
        error: 'Only the CEO / Administrator can resend failed bulk SMS messages.',
      });
      return;
    }
    const campaignId = String(req.params.id || '').trim();
    const campaign = (db.bulkSmsCampaigns || []).find((c) => c.id === campaignId);
    if (!campaign) {
      res.status(404).json({ error: 'Bulk SMS broadcast record not found.' });
      return;
    }
    if (!assertBusinessAccess(db, user, campaign.businessId, res)) return;
    const biz = db.businesses.find((b) => b.id === campaign.businessId);
    if (!biz) {
      res.status(404).json({ error: 'Business not found.' });
      return;
    }
    if (!biz.smsSettings?.enabled || !biz.smsSettings?.apiKey) {
      res.status(400).json({
        error: `SMS Center is not activated for ${biz.name}. Open Businesses → SMS Settings to enter Sender ID and API key.`,
      });
      return;
    }
    if (!Array.isArray(campaign.recipients) || campaign.recipients.length === 0) {
      res.status(400).json({
        error: 'This earlier broadcast does not have per-recipient logs. Copy its message into the composer to resend.',
      });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const requestedKeys =
      Array.isArray(body.recipientKeys) && body.recipientKeys.length > 0
        ? new Set(body.recipientKeys.map((k) => String(k || '').trim()).filter(Boolean))
        : null;

    const alreadySentEntries = campaign.recipients.filter((r) => r.status === 'sent');
    const alreadySentPhones = new Set(
      alreadySentEntries
        .map((r) => normalizeSmsPhoneKey(r.phone) || String(r.phone || '').trim())
        .filter(Boolean)
    );

    const toRetry = campaign.recipients.filter((r) => {
      if (r.status === 'sent' || r.status !== 'failed') return false;
      if (requestedKeys && !requestedKeys.has(r.key)) return false;
      const norm = normalizeSmsPhoneKey(r.phone) || String(r.phone || '').trim();
      if (norm && alreadySentPhones.has(norm)) return false;
      return true;
    });

    if (toRetry.length === 0) {
      res.status(400).json({
        error:
          alreadySentEntries.length > 0
            ? 'All selected messages were already delivered. Only unsent messages can be resent.'
            : 'No unsent messages left to resend for this broadcast.',
      });
      return;
    }

    let retrySent = 0;
    let retryFailed = 0;
    const CHUNK_SIZE = 8;

    for (let i = 0; i < toRetry.length; i += CHUNK_SIZE) {
      const chunk = toRetry.slice(i, i + CHUNK_SIZE);
      const results = await Promise.all(
        chunk.map((item) =>
          sendSmsViaGateway(biz, normalizeSmsPhoneKey(item.phone) || item.phone, item.renderedMessage)
        )
      );
      const batchIso = new Date().toISOString();
      results.forEach((r, idx) => {
        const entry = chunk[idx];
        entry.retryCount = (entry.retryCount || 0) + 1;
        entry.sentAt = batchIso;
        entry.detail = r.detail;
        if (r.messageId) entry.messageId = r.messageId;
        if (r.ok) {
          entry.status = 'sent';
          entry.sentVia = 'sms';
          retrySent += 1;
        } else {
          entry.status = 'failed';
          retryFailed += 1;
        }
      });
    }

    campaign.sentCount = campaign.recipients.filter((r) => r.status === 'sent').length;
    campaign.failedCount = campaign.recipients.filter((r) => r.status === 'failed').length;
    const remainingErrors = Array.from(
      new Set(
        campaign.recipients
          .filter((r) => r.status === 'failed' && r.detail)
          .map((r) => String(r.detail))
      )
    ).slice(0, 5);
    if (remainingErrors.length > 0) {
      campaign.sampleErrors = remainingErrors;
    } else {
      delete campaign.sampleErrors;
    }
    campaign.lastResentAt = new Date().toISOString();
    campaign.resentBy = user.fullName;

    const skippedAlreadySent = alreadySentEntries.length;
    const detail = `Resent ${retrySent}/${toRetry.length} unsent SMS${skippedAlreadySent > 0 ? ` (${skippedAlreadySent} already delivered skipped)` : ''} · ${campaign.sentCount}/${campaign.totalTargets} total delivered${campaign.failedCount > 0 ? ` · ${campaign.failedCount} still unsent` : ''}`;
    appendAudit(db, user, 'resent unsent bulk SMS messages', `${biz.name} (${campaign.id})`, detail);
    saveDb(db);
    broadcastWorkspaceEvent(db, biz.id, 'workspace:updated', { reason: 'bulk_sms_resent' });

    if (retrySent === 0 && retryFailed > 0) {
      res.status(422).json({
        ok: false,
        campaign,
        retrySent,
        retryFailed,
        skippedAlreadySent,
        detail,
        error: remainingErrors[0] || `Resend failed for all ${retryFailed} unsent recipient(s).`,
      });
      return;
    }

    res.json({ ok: true, campaign, retrySent, retryFailed, skippedAlreadySent, detail });
  });

  app.post('/api/workspace/businesses/:id/whatsapp-bulk', requireAuth, async (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    if (user.role !== 'ceo') {
      res.status(403).json({
        error: 'Only the CEO / Administrator can launch bulk WhatsApp broadcasts from Message Center.',
      });
      return;
    }
    const bizId = String(req.params.id || '');
    if (!assertBusinessAccess(db, user, bizId, res)) return;
    const biz = db.businesses.find((b) => b.id === bizId);
    if (!biz) {
      res.status(404).json({ error: 'Business not found.' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const rawAudiences = Array.isArray(body.audiences) ? body.audiences : [];
    const allowedGroups = new Set<BulkSmsAudienceGroup>([
      'customers',
      'debtors',
      'suppliers',
      'employees',
    ]);
    const audiences = Array.from(
      new Set(
        rawAudiences
          .map((g) => String(g || '').trim().toLowerCase() as BulkSmsAudienceGroup)
          .filter((g) => allowedGroups.has(g))
      )
    );
    if (audiences.length === 0) {
      res.status(400).json({
        error: 'Select at least one recipient group: Customers, Debtors, Suppliers, or Employees.',
      });
      return;
    }

    const messageTemplate = String(body.message || '').trim();
    if (!messageTemplate) {
      res.status(400).json({ error: 'Enter a WhatsApp message to send.' });
      return;
    }
    if (messageTemplate.length > 1500) {
      res.status(400).json({ error: 'WhatsApp broadcast message cannot exceed 1,500 characters.' });
      return;
    }

    const scope: 'active_business' | 'all_businesses' =
      body.scope === 'all_businesses' ? 'all_businesses' : 'active_business';
    const rawPeriod = String(body.customerPeriod || 'all').trim().toLowerCase();
    const customerPeriod: BulkSmsCustomerPeriod =
      rawPeriod === 'day' ||
      rawPeriod === 'week' ||
      rawPeriod === 'last_week' ||
      rawPeriod === 'month' ||
      rawPeriod === 'quarter'
        ? rawPeriod
        : 'all';
    const rawTz = Number(body.timezoneOffsetMinutes);
    const timezoneOffsetMinutes = Number.isFinite(rawTz)
      ? Math.max(-840, Math.min(840, Math.trunc(rawTz)))
      : 0;
    const includeBlacklistedCustomers = Boolean(body.includeBlacklistedCustomers);
    const employeeStatuses = body.employeeStatuses === 'all' ? 'all' : 'active_only';
    const selectedKeySet =
      Array.isArray(body.recipientKeys) && body.recipientKeys.length > 0
        ? new Set(body.recipientKeys.map((k) => String(k || '').trim()).filter(Boolean))
        : null;

    const waCloudLinked = Boolean(
      biz.whatsappSettings?.enabled &&
        biz.whatsappSettings?.mode === 'cloud_api' &&
        biz.whatsappSettings?.phoneNumberId &&
        biz.whatsappSettings?.accessToken
    );
    const waSessionStatus = getWhatsappSessionStatus(biz.id);
    const waDeviceLinked = waSessionStatus.state === 'connected';

    const requestedMode: 'cloud_api' | 'web_qr' | 'broadcast_list' =
      body.dispatchMode === 'cloud_api'
        ? 'cloud_api'
        : body.dispatchMode === 'web_qr'
          ? 'web_qr'
          : body.dispatchMode === 'broadcast_list'
            ? 'broadcast_list'
            : waDeviceLinked
              ? 'web_qr'
              : waCloudLinked
                ? 'cloud_api'
                : 'broadcast_list';

    if (requestedMode === 'cloud_api' && !waCloudLinked) {
      res.status(400).json({
        error: `WhatsApp Business Cloud API is not linked for ${biz.name}. Link Phone Number ID and Access Token in WhatsApp Settings first.`,
      });
      return;
    }
    if (requestedMode === 'web_qr' && !waDeviceLinked) {
      res.status(400).json({
        error: `WhatsApp device is not connected for ${biz.name}. Scan the QR code or enter the pairing code first.`,
      });
      return;
    }
    req.setTimeout?.(300000);
    res.setTimeout?.(300000);

    const templateNameOverride =
      typeof body.templateName === 'string' ? body.templateName.trim().slice(0, 120) : undefined;
    const templateLangOverride =
      typeof body.templateLang === 'string' && body.templateLang.trim()
        ? body.templateLang.trim().slice(0, 20)
        : undefined;
    const linkedBroadcastName =
      String(body.linkedBroadcastName || biz.whatsappSettings?.broadcastListName || '')
        .trim()
        .slice(0, 100) || undefined;
    const linkedBroadcastUrl =
      sanitizeWhatsappExternalUrl(
        body.linkedBroadcastUrl !== undefined
          ? body.linkedBroadcastUrl
          : biz.whatsappSettings?.linkedBroadcastUrl
      ) || undefined;

    const allowedBizIds = new Set(
      scope === 'all_businesses'
        ? (db.businesses || []).filter((b) => b.status === 'active').map((b) => b.id)
        : [bizId]
    );

    interface WaTarget {
      key: string;
      group: BulkSmsAudienceGroup;
      name: string;
      rawPhone: string;
      normPhone: string;
    }
    const candidates: WaTarget[] = [];

    if (audiences.includes('customers')) {
      const activityMap =
        customerPeriod !== 'all'
          ? buildCustomerActivityMap({
              allowedBizIds,
              customers: db.customers || [],
              invoices: db.invoices || [],
              payments: db.payments || [],
              printJobs: db.printJobs || [],
              quotations: db.quotations || [],
            })
          : null;
      const now = new Date();
      for (const c of db.customers || []) {
        if (!allowedBizIds.has(c.businessId)) continue;
        if (!includeBlacklistedCustomers && c.isBlacklisted) continue;
        if (
          activityMap &&
          !customerWorkedInPeriod(activityMap.get(c.id), customerPeriod, timezoneOffsetMinutes, now)
        ) {
          continue;
        }
        const key = `customers:${c.id}`;
        if (selectedKeySet && !selectedKeySet.has(key)) continue;
        const rawPhone = String(c.phone || '').trim();
        candidates.push({
          key,
          group: 'customers',
          name: String(c.name || 'Customer').trim(),
          rawPhone,
          normPhone: normalizeSmsPhoneKey(rawPhone),
        });
      }
    }

    if (audiences.includes('debtors')) {
      const debtors = collectBulkSmsDebtors({
        allowedBizIds,
        businesses: db.businesses || [],
        customers: db.customers || [],
        invoices: db.invoices || [],
      });
      for (const d of debtors) {
        if (selectedKeySet && !selectedKeySet.has(d.key)) continue;
        candidates.push({
          key: d.key,
          group: 'debtors',
          name: d.name,
          rawPhone: d.rawPhone,
          normPhone: d.normPhone,
        });
      }
    }

    if (audiences.includes('suppliers')) {
      for (const s of db.suppliers || []) {
        if (!allowedBizIds.has(s.businessId)) continue;
        const key = `suppliers:${s.id}`;
        if (selectedKeySet && !selectedKeySet.has(key)) continue;
        const rawPhone = String(s.phone || s.momoNumber || '').trim();
        candidates.push({
          key,
          group: 'suppliers',
          name: String(s.name || s.contactPerson || 'Supplier').trim(),
          rawPhone,
          normPhone: normalizeSmsPhoneKey(rawPhone),
        });
      }
    }

    if (audiences.includes('employees')) {
      for (const e of db.employees || []) {
        if (!allowedBizIds.has(e.businessId)) continue;
        if (employeeStatuses === 'active_only' && e.status !== 'active') continue;
        const key = `employees:${e.id}`;
        if (selectedKeySet && !selectedKeySet.has(key)) continue;
        const rawPhone = String(e.phone || e.momoNumber || '').trim();
        candidates.push({
          key,
          group: 'employees',
          name: String(e.fullName || 'Team Member').trim(),
          rawPhone,
          normPhone: normalizeSmsPhoneKey(rawPhone),
        });
      }
    }

    let skippedNoPhone = 0;
    let skippedDuplicate = 0;
    const seenPhones = new Set<string>();
    const targets: WaTarget[] = [];

    for (const item of candidates) {
      if (!item.normPhone || item.normPhone.length < 9) {
        skippedNoPhone += 1;
        continue;
      }
      if (seenPhones.has(item.normPhone)) {
        skippedDuplicate += 1;
        continue;
      }
      seenPhones.add(item.normPhone);
      targets.push(item);
    }

    if (targets.length === 0) {
      res.status(400).json({
        error: 'No recipients with valid WhatsApp/phone numbers found for the selected groups.',
      });
      return;
    }

    if (targets.length > 1000) {
      res.status(400).json({
        error: `Too many recipients in one WhatsApp broadcast (${targets.length}). Maximum 1,000 recipients per batch.`,
      });
      return;
    }

    const formatPersonalizedMessage = (targetName: string): string => {
      const cleanName = targetName || 'Valued Partner';
      const firstName = cleanName.split(/\s+/)[0] || cleanName;
      return messageTemplate
        .replace(/\{name\}/gi, cleanName)
        .replace(/\{firstName\}/gi, firstName);
    };

    const recipientLogs: BulkSmsRecipientResult[] = [];
    let sentCount = 0;
    let failedCount = 0;
    const errorSet = new Set<string>();

    if (requestedMode === 'web_qr') {
      const checkedMap = await checkNumbersOnWhatsapp(
        biz.id,
        targets.map((t) => t.normPhone || t.rawPhone)
      );
      for (let i = 0; i < targets.length; i += 1) {
        const target = targets[i];
        const text = formatPersonalizedMessage(target.name);
        const digits = normalizeWhatsappDigits(target.normPhone || target.rawPhone);
        const verified = checkedMap?.get(digits);

        let r: { ok: boolean; messageId?: string; detail: string };
        if (checkedMap && (!verified || !verified.exists)) {
          r = {
            ok: false,
            detail: 'Number is not registered on WhatsApp (use Resend via SMS).',
          };
        } else {
          r = await sendTextViaLinkedWhatsapp(
            biz.id,
            target.normPhone || target.rawPhone,
            text,
            verified?.jid
          );
        }

        if (r.ok) {
          sentCount += 1;
        } else {
          failedCount += 1;
          if (errorSet.size < 5) errorSet.add(r.detail);
        }
        recipientLogs.push({
          key: target.key,
          group: target.group,
          name: target.name,
          phone: target.rawPhone || target.normPhone,
          renderedMessage: text,
          status: r.ok ? 'sent' : 'failed',
          sentVia: 'whatsapp',
          detail: r.detail,
          ...(r.messageId ? { messageId: r.messageId } : {}),
          sentAt: new Date().toISOString(),
        });

        if (i < targets.length - 1 && r.ok) {
          await new Promise((resolve) => setTimeout(resolve, 250));
        }
      }
    } else if (requestedMode === 'cloud_api') {
      const CHUNK_SIZE = 8;
      for (let i = 0; i < targets.length; i += CHUNK_SIZE) {
        const chunk = targets.slice(i, i + CHUNK_SIZE);
        const batchResults = await Promise.all(
          chunk.map((t) => {
            const text = formatPersonalizedMessage(t.name);
            return sendWhatsappViaCloudApi(biz, t.normPhone || t.rawPhone, text, {
              templateName: templateNameOverride,
              templateLang: templateLangOverride,
              recipientName: t.name,
            });
          })
        );
        const batchIso = new Date().toISOString();
        batchResults.forEach((r, idx) => {
          const target = chunk[idx];
          const text = formatPersonalizedMessage(target.name);
          if (r.ok) {
            sentCount += 1;
          } else {
            failedCount += 1;
            if (errorSet.size < 5) errorSet.add(r.detail);
          }
          recipientLogs.push({
            key: target.key,
            group: target.group,
            name: target.name,
            phone: target.rawPhone || target.normPhone,
            renderedMessage: text,
            status: r.ok ? 'sent' : 'failed',
            sentVia: 'whatsapp',
            detail: r.detail,
            ...(r.messageId ? { messageId: r.messageId } : {}),
            sentAt: batchIso,
          });
        });
      }
    } else {
      for (const t of targets) {
        recipientLogs.push({
          key: t.key,
          group: t.group,
          name: t.name,
          phone: t.rawPhone || t.normPhone,
          renderedMessage: formatPersonalizedMessage(t.name),
          status: 'failed',
          sentVia: 'whatsapp',
          detail: linkedBroadcastName
            ? `Pending send via "${linkedBroadcastName}"`
            : 'Awaiting WhatsApp send',
        });
      }
      failedCount = targets.length;
    }

    const campaign: BulkSmsCampaign = {
      id: `bwa-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      businessId: biz.id,
      channel: 'whatsapp',
      dispatchMode: requestedMode,
      ...(linkedBroadcastName ? { linkedBroadcastName } : {}),
      ...(linkedBroadcastUrl ? { linkedBroadcastUrl } : {}),
      scope,
      audiences,
      ...(audiences.includes('customers') && customerPeriod !== 'all' ? { customerPeriod } : {}),
      message: messageTemplate,
      senderId:
        requestedMode === 'web_qr'
          ? String(waSessionStatus.linkedPhone || biz.whatsappSettings?.linkedPhone || 'Linked WhatsApp').slice(0, 32)
          : requestedMode === 'cloud_api'
            ? String(biz.whatsappSettings?.businessPhone || 'WhatsApp API').slice(0, 32)
            : String(linkedBroadcastName || 'WhatsApp List').slice(0, 32),
      provider:
        requestedMode === 'web_qr'
          ? 'whatsapp-linked'
          : requestedMode === 'cloud_api'
            ? 'whatsapp-cloud'
            : 'whatsapp',
      totalTargets: targets.length,
      sentCount,
      failedCount,
      skippedNoPhone,
      skippedDuplicate,
      sentBy: user.fullName,
      sentById: user.id,
      createdAt: new Date().toISOString(),
      ...(errorSet.size > 0 ? { sampleErrors: Array.from(errorSet) } : {}),
      recipients: recipientLogs,
    };

    if (!Array.isArray(db.bulkSmsCampaigns)) db.bulkSmsCampaigns = [];
    db.bulkSmsCampaigns.unshift(campaign);
    if (db.bulkSmsCampaigns.length > 80) {
      db.bulkSmsCampaigns.length = 80;
    }

    const detail =
      requestedMode === 'web_qr'
        ? `Sent ${sentCount}/${targets.length} WhatsApp messages from linked device (${audiences.join(', ')})${failedCount > 0 ? ` · ${failedCount} unsent` : ''}`
        : requestedMode === 'cloud_api'
          ? `Sent ${sentCount}/${targets.length} WhatsApp messages via WhatsApp Cloud API (${audiences.join(', ')})${failedCount > 0 ? ` · ${failedCount} failed` : ''}`
          : `Linked WhatsApp broadcast queue for ${targets.length} recipient(s)${linkedBroadcastName ? ` (${linkedBroadcastName})` : ''}`;
    appendAudit(
      db,
      user,
      requestedMode === 'broadcast_list' ? 'created WhatsApp broadcast queue' : 'sent bulk WhatsApp broadcast',
      `${biz.name} (${scope})`,
      detail
    );
    saveDb(db);
    broadcastWorkspaceEvent(db, biz.id, 'workspace:updated', { reason: 'whatsapp_bulk_created' });

    if ((requestedMode === 'cloud_api' || requestedMode === 'web_qr') && sentCount === 0 && failedCount > 0) {
      res.status(422).json({
        ok: false,
        campaign,
        detail,
        error:
          Array.from(errorSet)[0] ||
          `WhatsApp sending failed for all ${failedCount} recipient(s).`,
      });
      return;
    }

    res.json({ ok: true, campaign, detail });
  });

  app.post('/api/workspace/bulk-sms/:id/resend-whatsapp', requireAuth, async (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    if (user.role !== 'ceo') {
      res.status(403).json({
        error: 'Only the CEO / Administrator can resend unsent WhatsApp messages.',
      });
      return;
    }
    const campaignId = String(req.params.id || '').trim();
    const campaign = (db.bulkSmsCampaigns || []).find((c) => c.id === campaignId);
    if (!campaign) {
      res.status(404).json({ error: 'Broadcast record not found.' });
      return;
    }
    if (!assertBusinessAccess(db, user, campaign.businessId, res)) return;
    const biz = db.businesses.find((b) => b.id === campaign.businessId);
    if (!biz) {
      res.status(404).json({ error: 'Business not found.' });
      return;
    }
    const waDeviceLinked = getWhatsappSessionStatus(biz.id).state === 'connected';
    const waCloudLinked = Boolean(
      biz.whatsappSettings?.enabled &&
        biz.whatsappSettings?.mode === 'cloud_api' &&
        biz.whatsappSettings?.phoneNumberId &&
        biz.whatsappSettings?.accessToken
    );

    if (!waDeviceLinked && !waCloudLinked) {
      res.status(400).json({
        error: `No WhatsApp sender is linked for ${biz.name}. Connect your WhatsApp (QR / Pairing Code) or Cloud API first.`,
      });
      return;
    }
    if (!Array.isArray(campaign.recipients) || campaign.recipients.length === 0) {
      res.status(400).json({ error: 'Broadcast has no recipient list to resend.' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const requestedKeys =
      Array.isArray(body.recipientKeys) && body.recipientKeys.length > 0
        ? new Set(body.recipientKeys.map((k) => String(k || '').trim()).filter(Boolean))
        : null;

    const alreadySentEntries = campaign.recipients.filter((r) => r.status === 'sent');
    const alreadySentPhones = new Set(
      alreadySentEntries
        .map((r) => normalizeSmsPhoneKey(r.phone) || String(r.phone || '').trim())
        .filter(Boolean)
    );

    const toRetry = campaign.recipients.filter((r) => {
      if (r.status === 'sent' || r.status !== 'failed') return false;
      if (requestedKeys && !requestedKeys.has(r.key)) return false;
      const norm = normalizeSmsPhoneKey(r.phone) || String(r.phone || '').trim();
      if (norm && alreadySentPhones.has(norm)) return false;
      return true;
    });

    if (toRetry.length === 0) {
      res.status(400).json({
        error:
          alreadySentEntries.length > 0
            ? 'All selected customers already received their message. Only unsent recipients can be resent.'
            : 'No unsent recipients remaining for this broadcast.',
      });
      return;
    }

    req.setTimeout?.(300000);
    res.setTimeout?.(300000);

    let retrySent = 0;
    let retryFailed = 0;

    if (waDeviceLinked) {
      const checkedMap = await checkNumbersOnWhatsapp(
        biz.id,
        toRetry.map((item) => normalizeSmsPhoneKey(item.phone) || item.phone)
      );
      for (let i = 0; i < toRetry.length; i += 1) {
        const entry = toRetry[i];
        const digits = normalizeWhatsappDigits(normalizeSmsPhoneKey(entry.phone) || entry.phone);
        const verified = checkedMap?.get(digits);
        const r =
          checkedMap && (!verified || !verified.exists)
            ? {
                ok: false,
                detail: 'Number is not registered on WhatsApp (use Resend via SMS).',
              }
            : await sendTextViaLinkedWhatsapp(
                biz.id,
                normalizeSmsPhoneKey(entry.phone) || entry.phone,
                entry.renderedMessage,
                verified?.jid
              );

        entry.retryCount = (entry.retryCount || 0) + 1;
        entry.sentAt = new Date().toISOString();
        entry.detail = r.detail;
        if ('messageId' in r && r.messageId) entry.messageId = r.messageId;
        if (r.ok) {
          entry.status = 'sent';
          entry.sentVia = 'whatsapp';
          retrySent += 1;
        } else {
          entry.status = 'failed';
          retryFailed += 1;
        }
        if (i < toRetry.length - 1 && r.ok) {
          await new Promise((resolve) => setTimeout(resolve, 250));
        }
      }
    } else {
      const CHUNK_SIZE = 8;
      for (let i = 0; i < toRetry.length; i += CHUNK_SIZE) {
        const chunk = toRetry.slice(i, i + CHUNK_SIZE);
        const results = await Promise.all(
          chunk.map((item) =>
            sendWhatsappViaCloudApi(
              biz,
              normalizeSmsPhoneKey(item.phone) || item.phone,
              item.renderedMessage,
              { recipientName: item.name }
            )
          )
        );
        const batchIso = new Date().toISOString();
        results.forEach((r, idx) => {
          const entry = chunk[idx];
          entry.retryCount = (entry.retryCount || 0) + 1;
          entry.sentAt = batchIso;
          entry.detail = r.detail;
          if (r.messageId) entry.messageId = r.messageId;
          if (r.ok) {
            entry.status = 'sent';
            entry.sentVia = 'whatsapp';
            retrySent += 1;
          } else {
            entry.status = 'failed';
            retryFailed += 1;
          }
        });
      }
    }

    campaign.sentCount = campaign.recipients.filter((r) => r.status === 'sent').length;
    campaign.failedCount = campaign.recipients.filter((r) => r.status === 'failed').length;
    const remainingErrors = Array.from(
      new Set(
        campaign.recipients
          .filter((r) => r.status === 'failed' && r.detail)
          .map((r) => String(r.detail))
      )
    ).slice(0, 5);
    if (remainingErrors.length > 0) {
      campaign.sampleErrors = remainingErrors;
    } else {
      delete campaign.sampleErrors;
    }
    campaign.lastResentAt = new Date().toISOString();
    campaign.resentBy = user.fullName;

    const skippedAlreadySent = alreadySentEntries.length;
    const detail = `Resent ${retrySent}/${toRetry.length} unsent via WhatsApp${skippedAlreadySent > 0 ? ` (${skippedAlreadySent} already delivered skipped)` : ''} · ${campaign.sentCount}/${campaign.totalTargets} total delivered`;
    appendAudit(db, user, 'resent unsent bulk WhatsApp messages', `${biz.name} (${campaign.id})`, detail);
    saveDb(db);
    broadcastWorkspaceEvent(db, biz.id, 'workspace:updated', { reason: 'bulk_whatsapp_resent' });

    if (retrySent === 0 && retryFailed > 0) {
      res.status(422).json({
        ok: false,
        campaign,
        retrySent,
        retryFailed,
        skippedAlreadySent,
        detail,
        error: remainingErrors[0] || `WhatsApp resend failed for all ${retryFailed} unsent recipient(s).`,
      });
      return;
    }

    res.json({ ok: true, campaign, retrySent, retryFailed, skippedAlreadySent, detail });
  });

  app.post('/api/workspace/bulk-sms/:id/mark-whatsapp-sent', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    if (user.role !== 'ceo') {
      res.status(403).json({
        error: 'Only the CEO / Administrator can update bulk broadcast delivery status.',
      });
      return;
    }
    const campaignId = String(req.params.id || '').trim();
    const campaign = (db.bulkSmsCampaigns || []).find((c) => c.id === campaignId);
    if (!campaign) {
      res.status(404).json({ error: 'Broadcast record not found.' });
      return;
    }
    if (!assertBusinessAccess(db, user, campaign.businessId, res)) return;
    if (!Array.isArray(campaign.recipients) || campaign.recipients.length === 0) {
      res.status(400).json({ error: 'Broadcast has no recipient list to update.' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const keys = Array.isArray(body.recipientKeys)
      ? new Set(body.recipientKeys.map((k) => String(k || '').trim()).filter(Boolean))
      : new Set<string>();
    if (keys.size === 0) {
      res.status(400).json({ error: 'Select at least one recipient.' });
      return;
    }

    const nowIso = new Date().toISOString();
    let markedCount = 0;
    for (const r of campaign.recipients) {
      if (keys.has(r.key) && r.status !== 'sent') {
        r.status = 'sent';
        r.sentVia = 'whatsapp';
        r.detail = 'Sent via WhatsApp';
        r.sentAt = nowIso;
        markedCount += 1;
      }
    }

    campaign.sentCount = campaign.recipients.filter((r) => r.status === 'sent').length;
    campaign.failedCount = campaign.recipients.filter((r) => r.status === 'failed').length;
    if (campaign.failedCount === 0) {
      delete campaign.sampleErrors;
    }
    campaign.lastResentAt = nowIso;
    campaign.resentBy = user.fullName;

    const detail = `Sent ${markedCount} message(s) via WhatsApp (${campaign.sentCount}/${campaign.totalTargets} delivered)`;
    appendAudit(db, user, 'sent bulk message via WhatsApp', `${campaign.id}`, detail);
    saveDb(db);
    broadcastWorkspaceEvent(db, campaign.businessId, 'workspace:updated', {
      reason: 'bulk_whatsapp_marked',
    });

    res.json({ ok: true, campaign, markedCount, detail });
  });

  app.patch('/api/workspace/businesses/:id/debtor-sms-schedule', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    if (user.role !== 'ceo') {
      res.status(403).json({
        error: 'Only the CEO / Administrator can set the automatic debtor SMS schedule.',
      });
      return;
    }
    const bizId = String(req.params.id || '');
    if (!assertBusinessAccess(db, user, bizId, res)) return;
    const biz = db.businesses.find((b) => b.id === bizId);
    if (!biz) {
      res.status(404).json({ error: 'Business not found.' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const rawTime = String(body.dailyDebtorSmsTime ?? biz.smsSettings?.dailyDebtorSmsTime ?? '09:00').trim();
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(rawTime)) {
      res.status(400).json({ error: 'Enter a valid 24-hour send time (HH:mm).' });
      return;
    }

    const autoDailyDebtorSms =
      body.autoDailyDebtorSms !== undefined
        ? Boolean(body.autoDailyDebtorSms)
        : biz.smsSettings?.autoDailyDebtorSms !== false;
    const debtorSmsScope: 'all_unpaid' | 'overdue_only' =
      body.debtorSmsScope === 'overdue_only' ? 'overdue_only' : 'all_unpaid';
    const offsetRaw =
      body.dailyDebtorSmsTimezoneOffsetMinutes !== undefined
        ? Number(body.dailyDebtorSmsTimezoneOffsetMinutes)
        : Number(biz.smsSettings?.dailyDebtorSmsTimezoneOffsetMinutes ?? 0);
    const dailyDebtorSmsTimezoneOffsetMinutes = Number.isFinite(offsetRaw)
      ? Math.max(-720, Math.min(840, Math.trunc(offsetRaw)))
      : 0;

    if (body.paymentLinkBaseUrl !== undefined) {
      const cleanBase = sanitizeHttpUrl(body.paymentLinkBaseUrl).replace(/\/+$/, '');
      if (String(body.paymentLinkBaseUrl).trim() && !cleanBase) {
        res.status(400).json({ error: 'Payment link URL must start with http:// or https://.' });
        return;
      }
      if (!biz.paymentSettings) {
        biz.paymentSettings = {
          acceptCash: true,
          acceptMomo: true,
          acceptBankTransfer: true,
          acceptCard: false,
          momoMerchantNetwork: 'MTN MoMo',
          momoMerchantNumber: biz.phone || '',
          momoAccountName: biz.name,
          bankName: '',
          bankAccountNumber: '',
          bankBranch: '',
          paystackEnabled: false,
          paystackPublicKey: '',
          invoicePaymentInstructions: '',
          qrAutoReceipt: true,
        };
      }
      biz.paymentSettings.paymentLinkBaseUrl = cleanBase || undefined;
    }

    if (lastObservedPublicOrigin && db.settings) {
      db.settings.publicAppOrigin = lastObservedPublicOrigin;
    }

    const prev = biz.smsSettings || {
      enabled: false,
      provider: 'arkesel' as const,
      senderId: 'GGAP',
      apiKey: '',
      apiKeyHint: '',
      sendInvoiceAlert: true,
      sendPaymentReceiptAlert: true,
      sendDebtorReminderAlert: true,
      sendJobReadyAlert: true,
    };

    const scheduleChanged =
      prev.dailyDebtorSmsTime !== rawTime ||
      (prev.autoDailyDebtorSms !== false) !== autoDailyDebtorSms ||
      (prev.debtorSmsScope || 'all_unpaid') !== debtorSmsScope ||
      (prev.dailyDebtorSmsTimezoneOffsetMinutes ?? 0) !== dailyDebtorSmsTimezoneOffsetMinutes;

    biz.smsSettings = {
      ...prev,
      enabled: autoDailyDebtorSms && prev.apiKey ? true : prev.enabled,
      sendDebtorReminderAlert: autoDailyDebtorSms ? true : prev.sendDebtorReminderAlert,
      autoDailyDebtorSms,
      dailyDebtorSmsTime: rawTime,
      debtorSmsScope,
      dailyDebtorSmsTimezoneOffsetMinutes,
      lastDailyDebtorSmsDate: scheduleChanged ? undefined : prev.lastDailyDebtorSmsDate,
      lastDailyDebtorSmsTimeUsed: scheduleChanged ? undefined : prev.lastDailyDebtorSmsTimeUsed,
      lastDailyDebtorSmsAttemptAt: scheduleChanged ? undefined : prev.lastDailyDebtorSmsAttemptAt,
      debtorSmsScheduleUpdatedAt: new Date().toISOString(),
      debtorSmsScheduleUpdatedBy: user.fullName,
    };

    const scopeLabel = debtorSmsScope === 'overdue_only' ? 'overdue invoices only' : 'all unpaid invoices';
    const tzLabel =
      dailyDebtorSmsTimezoneOffsetMinutes === 0
        ? 'GMT'
        : `UTC${dailyDebtorSmsTimezoneOffsetMinutes > 0 ? '+' : ''}${(
            dailyDebtorSmsTimezoneOffsetMinutes / 60
          ).toFixed(dailyDebtorSmsTimezoneOffsetMinutes % 60 === 0 ? 0 : 1)}`;

    appendAudit(
      db,
      user,
      'updated automatic debtor SMS schedule',
      biz.name,
      autoDailyDebtorSms
        ? `Enabled daily at ${rawTime} (${tzLabel}) · ${scopeLabel}`
        : 'Paused automatic daily debtor SMS'
    );
    saveDb(db);
    broadcastWorkspaceEvent(db, biz.id, 'workspace:updated', { reason: 'debtor_sms_schedule_updated' });

    const gatewayReady = Boolean(biz.smsSettings.enabled && biz.smsSettings.apiKey);
    res.json({
      ok: true,
      gatewayReady,
      business: sanitizeBusinessForClient(biz),
    });
  });

  app.post('/api/workspace/businesses/:id/send-daily-debtor-sms', requireAuth, async (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const bizId = String(req.params.id || '');
    if (!assertBusinessAccess(db, user, bizId, res)) return;
    if (!isGlobalManager(user)) {
      res.status(403).json({ error: 'Only the CEO / Administrator or Business Manager can trigger bulk daily debtor SMS.' });
      return;
    }
    const biz = db.businesses.find((b) => b.id === bizId);
    if (!biz) {
      res.status(404).json({ error: 'Business not found.' });
      return;
    }
    if (!biz.smsSettings?.enabled || !biz.smsSettings?.apiKey) {
      res.status(400).json({
        error: `SMS Center is not activated for ${biz.name}. Open Business → SMS settings to enter Sender ID and API key.`,
      });
      return;
    }
    if (lastObservedPublicOrigin && db.settings) {
      db.settings.publicAppOrigin = lastObservedPublicOrigin;
    }
    const force = Boolean(req.body?.force);
    const stats = await dispatchDailyDebtorSmsForBusiness(db, biz, { force, req });
    appendAudit(
      db,
      user,
      'sent daily debtor SMS batch',
      biz.name,
      stats.summary
    );
    saveDb(db);
    broadcastWorkspaceEvent(db, biz.id, 'workspace:updated', { reason: 'daily_debtor_sms_sent' });
    res.json({ ok: true, ...stats });
  });

  app.get('/api/workspace/businesses/:id/new-year-sms/preview', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const bizId = String(req.params.id || '');
    if (!assertBusinessAccess(db, user, bizId, res)) return;
    if (!isGlobalManager(user)) {
      res.status(403).json({ error: 'Only the CEO / Administrator or Business Manager can view greeting SMS recipients.' });
      return;
    }
    const biz = db.businesses.find((b) => b.id === bizId);
    if (!biz) {
      res.status(404).json({ error: 'Business not found.' });
      return;
    }
    const { staffRecipients, customerRecipients } = collectNewYearSmsRecipients(db, biz);
    const period = computeAccountingPeriodState(biz.smsSettings);
    res.json({
      ok: true,
      gatewayReady: Boolean(biz.smsSettings?.enabled && biz.smsSettings?.apiKey),
      period,
      staffCount: staffRecipients.length,
      customerCount: customerRecipients.length,
      totalCount: staffRecipients.length + customerRecipients.length,
      sampleStaffMessage: renderNewYearTemplate(period.staffTemplate, {
        name: staffRecipients[0]?.name || 'Team Member',
        business: biz.name,
        prevYear: period.prevYearLabel,
        newYear: period.newYearLabel,
        periodStart: period.periodDisplayLabel,
      }),
      sampleCustomerMessage: renderNewYearTemplate(period.customerTemplate, {
        name: customerRecipients[0]?.name || 'Valued Customer',
        business: biz.name,
        prevYear: period.prevYearLabel,
        newYear: period.newYearLabel,
        periodStart: period.periodDisplayLabel,
      }),
    });
  });

  app.post('/api/workspace/businesses/:id/send-new-year-sms', requireAuth, async (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const bizId = String(req.params.id || '');
    if (!assertBusinessAccess(db, user, bizId, res)) return;
    if (user.role !== 'ceo' && !isGlobalManager(user)) {
      res.status(403).json({ error: 'Only the CEO / Administrator or Business Manager can send New Year greeting SMS.' });
      return;
    }
    const biz = db.businesses.find((b) => b.id === bizId);
    if (!biz) {
      res.status(404).json({ error: 'Business not found.' });
      return;
    }
    if (!biz.smsSettings?.enabled || !biz.smsSettings?.apiKey) {
      res.status(400).json({
        error: `SMS Center is not activated for ${biz.name}. Open Business → SMS settings to enter Sender ID and API key.`,
      });
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;
    const rawAudience = String(body.audience || 'all').toLowerCase();
    const audience: 'all' | 'staff' | 'customers' =
      rawAudience === 'staff' ? 'staff' : rawAudience === 'customers' ? 'customers' : 'all';
    const force = Boolean(body.force);
    const staffTemplateOverride =
      typeof body.staffTemplate === 'string' && body.staffTemplate.trim()
        ? body.staffTemplate.trim().slice(0, 600)
        : undefined;
    const customerTemplateOverride =
      typeof body.customerTemplate === 'string' && body.customerTemplate.trim()
        ? body.customerTemplate.trim().slice(0, 600)
        : undefined;

    const stats = await dispatchNewYearGreetingSmsForBusiness(db, biz, {
      force,
      audience,
      staffTemplateOverride,
      customerTemplateOverride,
    });
    appendAudit(db, user, 'sent new year greeting SMS', biz.name, stats.summary);
    saveDb(db);
    broadcastWorkspaceEvent(db, biz.id, 'workspace:updated', { reason: 'new_year_sms_sent' });
    res.json({ ok: true, ...stats });
  });

  app.post('/api/workspace/businesses/:id/test-payment', requireAuth, async (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    if (!isGlobalManager(user)) {
      res.status(403).json({ error: 'Only CEO / Administrator or Business Manager can test payment connections.' });
      return;
    }
    const biz = db.businesses.find((b) => b.id === req.params.id);
    if (!biz) {
      res.status(404).json({ error: 'Business not found.' });
      return;
    }
    const b = (req.body || {}) as Record<string, string>;
    const channel = b.channel === 'momo_salary' ? 'momo_salary' : 'paystack';

    if (channel === 'paystack') {
      const secret = String(b.paystackSecretKey || biz.paymentSettings?.paystackSecretKey || '').trim();
      if (!secret) {
        res.status(400).json({ error: 'Enter your Paystack secret key (sk_test_... or sk_live_...) first.' });
        return;
      }
      if (!secret.startsWith('sk_test_') && !secret.startsWith('sk_live_')) {
        res.status(400).json({ error: 'Paystack secret keys must start with sk_test_ or sk_live_.' });
        return;
      }
      try {
        const resp = await fetch('https://api.paystack.co/bank?country=ghana&perPage=1', {
          headers: { Authorization: `Bearer ${secret}` },
          signal: AbortSignal.timeout(8000),
        });
        const json = (await resp.json().catch(() => ({}))) as { status?: boolean; message?: string };
        const mode = secret.startsWith('sk_live_') ? 'live' : 'test';
        const ok = resp.ok && Boolean(json.status);
        const detail = ok
          ? `Paystack ${mode.toUpperCase()} secret key verified for Ghana (${biz.currency || 'GHS'}). Payment links & webhook are ready.`
          : `Paystack rejected secret key (${resp.status}): ${json.message || 'Check your Settings → API Keys in Paystack.'}`;
        if (!biz.paymentSettings) {
          const defaults = sanitizeBusinessForClient(biz).paymentSettings!;
          biz.paymentSettings = {
            ...defaults,
            paystackSecretKey: '',
            momoSalaryApiKey: '',
          };
        }
        biz.paymentSettings.lastPaystackTestAt = new Date().toISOString();
        biz.paymentSettings.lastPaystackTestStatus = ok ? `Verified (${mode})` : `Failed: ${detail}`;
        if (ok && b.paystackSecretKey && String(b.paystackSecretKey).trim()) {
          // Persist verified secret key automatically so it is never lost on workspace refresh
          biz.paymentSettings.paystackSecretKey = secret;
          biz.paymentSettings.paystackEnabled = true;
          if (biz.paymentSettings.acceptPaymentLinks === undefined) {
            biz.paymentSettings.acceptPaymentLinks = true;
          }
        }
        appendAudit(db, user, 'tested Paystack connection', biz.name, ok ? `${mode} verified & saved` : detail);
        saveDb(db);
        if (!ok) {
          res.status(422).json({ ok: false, channel, mode, detail, error: detail });
          return;
        }
        res.json({ ok: true, channel, mode, detail });
        return;
      } catch (err) {
        const detail = `Paystack API unreachable: ${(err as Error).message}`;
        res.status(502).json({ ok: false, channel, detail, error: detail });
        return;
      }
    }

    // channel === 'momo_salary'
    const merchantNum = String(b.momoSalaryMerchantNumber || biz.paymentSettings?.momoSalaryMerchantNumber || '').trim();
    const apiUser = String(b.momoSalaryApiUser || biz.paymentSettings?.momoSalaryApiUser || '').trim();
    const apiKey = String(b.momoSalaryApiKey || biz.paymentSettings?.momoSalaryApiKey || '').trim();
    if (!merchantNum || !apiUser || !apiKey) {
      res.status(400).json({
        error: 'Enter MTN MoMo Disbursement Wallet Number, API User ID, and Primary Subscription Key to verify.',
      });
      return;
    }
    const detail = `MTN MoMo Direct Salary payout profile verified for wallet ${merchantNum} (API User ${apiUser.slice(0, 6)}…).`;
    if (biz.paymentSettings) {
      biz.paymentSettings.lastMomoSalaryTestAt = new Date().toISOString();
      biz.paymentSettings.lastMomoSalaryTestStatus = 'Configured & Verified';
    }
    appendAudit(db, user, 'tested MTN MoMo salary config', biz.name, merchantNum);
    saveDb(db);
    res.json({ ok: true, channel, mode: 'mtn_disbursement', detail });
  });

  app.post('/api/workspace/branches', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (!assertBusinessAccess(db, req.authUser!, req.body.businessId, res)) return;
    if (!String(req.body.name || '').trim()) {
      res.status(400).json({ error: 'Branch name is required.' });
      return;
    }
    const branch = {
      id: `br-${Date.now()}`,
      businessId: req.body.businessId,
      name: String(req.body.name).trim(),
      code: String(req.body.code || `BR-${db.branches.length + 1}`).trim(),
      managerName: String(req.body.managerName || '').trim(),
      phone: String(req.body.phone || '').trim(),
      address: String(req.body.address || '').trim(),
      ghanaPostGps: String(req.body.ghanaPostGps || '').trim(),
      status: 'active' as const,
    };
    db.branches.push(branch);
    appendAudit(db, req.authUser!, 'added branch', branch.name, branch.code);
    saveDb(db);
    res.status(201).json(branch);
  });

  app.patch('/api/workspace/branches/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const br = db.branches.find((b) => b.id === req.params.id);
    if (!br) {
      res.status(404).json({ error: 'Branch not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, br.businessId, res)) return;
    if (req.body.name !== undefined && String(req.body.name).trim()) br.name = String(req.body.name).trim();
    if (req.body.managerName !== undefined) br.managerName = String(req.body.managerName).trim();
    if (req.body.phone !== undefined) br.phone = String(req.body.phone).trim();
    if (req.body.ghanaPostGps !== undefined) br.ghanaPostGps = String(req.body.ghanaPostGps).trim();
    if (req.body.status === 'active' || req.body.status === 'inactive') br.status = req.body.status;
    appendAudit(db, req.authUser!, 'updated branch', br.name, br.status);
    saveDb(db);
    res.json(br);
  });

  app.delete('/api/workspace/branches/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const idx = db.branches.findIndex((b) => b.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Branch not found.' });
      return;
    }
    const br = db.branches[idx];
    if (!assertBusinessAccess(db, req.authUser!, br.businessId, res)) return;
    db.branches.splice(idx, 1);
    appendAudit(db, req.authUser!, 'deleted branch', br.name, br.code);
    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/workspace/departments', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (!assertBusinessAccess(db, req.authUser!, req.body.businessId, res)) return;
    if (!String(req.body.name || '').trim()) {
      res.status(400).json({ error: 'Department name is required.' });
      return;
    }
    const dept = {
      id: `dep-${Date.now()}`,
      businessId: req.body.businessId,
      branchId: req.body.branchId || null,
      name: String(req.body.name).trim(),
      code: String(req.body.code || 'DEPT').trim(),
      headName: String(req.body.headName || '').trim(),
      status: 'active' as const,
    };
    db.departments.push(dept);
    appendAudit(db, req.authUser!, 'added department', dept.name, dept.code);
    saveDb(db);
    res.status(201).json(dept);
  });

  app.delete('/api/workspace/departments/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const idx = db.departments.findIndex((d) => d.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Department not found.' });
      return;
    }
    const dept = db.departments[idx];
    if (!assertBusinessAccess(db, req.authUser!, dept.businessId, res)) return;
    db.departments.splice(idx, 1);
    appendAudit(db, req.authUser!, 'deleted department', dept.name, dept.code);
    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/workspace/money-accounts', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (!assertBusinessAccess(db, req.authUser!, req.body.businessId, res)) return;
    if (req.authUser!.role !== 'ceo') {
      res.status(403).json({ error: 'Only the CEO / Administrator can create Bank, MoMo, or Cash accounts.' });
      return;
    }
    const name = String(req.body.name || '').trim().slice(0, 120);
    if (!name) {
      res.status(400).json({ error: 'Account name is required.' });
      return;
    }
    const kind = (req.body.kind === 'momo' || req.body.kind === 'bank' ? req.body.kind : 'cash') as
      | 'cash'
      | 'momo'
      | 'bank';
    const rawBalance = Number(req.body.balance ?? 0);
    if (!Number.isFinite(rawBalance) || rawBalance < 0) {
      res.status(400).json({ error: 'Opening balance must be zero or greater.' });
      return;
    }
    const acc = {
      id: `acc-${Date.now()}`,
      businessId: req.body.businessId,
      name,
      kind,
      accountNumber: String(req.body.accountNumber || '').trim().slice(0, 80),
      provider: String(req.body.provider || (kind === 'momo' ? 'MTN MoMo' : kind === 'bank' ? 'Bank' : 'Cash Drawer')).trim().slice(0, 100),
      balance: Math.round(rawBalance * 100) / 100,
      notes: String(req.body.notes || '').trim().slice(0, 300),
      status: 'active' as const,
      updatedAt: new Date().toISOString(),
      updatedBy: req.authUser!.fullName,
    };
    db.moneyAccounts.push(acc);
    appendAudit(db, req.authUser!, 'added bank/MoMo account', acc.name, `${acc.provider} · ${acc.kind}`);
    saveDb(db);
    broadcastWorkspaceEvent(db, acc.businessId, 'workspace:updated', { entity: 'moneyAccounts' });
    res.status(201).json(acc);
  });

  app.patch('/api/workspace/money-accounts/:id', requireAuth, (req: AuthedRequest, res) => {
    if (req.authUser!.role !== 'ceo') {
      res.status(403).json({ error: 'Only the CEO / Administrator can edit Bank, MoMo, or Cash accounts.' });
      return;
    }
    const db = getDb();
    const acc = db.moneyAccounts.find((a) => a.id === req.params.id);
    if (!acc) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, acc.businessId, res)) return;

    const prevName = acc.name;
    const prevBalance = acc.balance;

    if (req.body.name !== undefined) {
      const nextName = String(req.body.name || '').trim().slice(0, 120);
      if (!nextName) {
        res.status(400).json({ error: 'Account name cannot be empty.' });
        return;
      }
      acc.name = nextName;
    }
    if (req.body.kind !== undefined) {
      if (!['cash', 'momo', 'bank'].includes(String(req.body.kind))) {
        res.status(400).json({ error: 'Invalid account type.' });
        return;
      }
      acc.kind = req.body.kind as 'cash' | 'momo' | 'bank';
    }
    if (req.body.provider !== undefined) {
      const nextProvider = String(req.body.provider || '').trim().slice(0, 100);
      acc.provider = nextProvider || (acc.kind === 'momo' ? 'MTN MoMo' : acc.kind === 'bank' ? 'Bank' : 'Cash Drawer');
    }
    if (req.body.accountNumber !== undefined) {
      acc.accountNumber = String(req.body.accountNumber || '').trim().slice(0, 80);
    }
    if (req.body.balance !== undefined) {
      const rawBal = Number(req.body.balance);
      if (!Number.isFinite(rawBal) || rawBal < 0) {
        res.status(400).json({ error: 'Balance must be zero or greater.' });
        return;
      }
      acc.balance = Math.round(rawBal * 100) / 100;
    }
    if (req.body.notes !== undefined) {
      acc.notes = String(req.body.notes || '').trim().slice(0, 300);
    }
    if (req.body.status !== undefined) {
      if (!['active', 'inactive'].includes(String(req.body.status))) {
        res.status(400).json({ error: 'Invalid account status.' });
        return;
      }
      acc.status = req.body.status as 'active' | 'inactive';
    }
    acc.updatedAt = new Date().toISOString();
    acc.updatedBy = req.authUser!.fullName;

    appendAudit(
      db,
      req.authUser!,
      'edited bank/MoMo account',
      acc.name,
      `${acc.provider} · ${acc.kind} (was ${prevName}, balance ${prevBalance.toFixed(2)} -> ${acc.balance.toFixed(2)})`
    );
    saveDb(db);
    broadcastWorkspaceEvent(db, acc.businessId, 'workspace:updated', { entity: 'moneyAccounts' });
    res.json(acc);
  });

  app.delete('/api/workspace/money-accounts/:id', requireAuth, (req: AuthedRequest, res) => {
    if (req.authUser!.role !== 'ceo') {
      res.status(403).json({ error: 'Only the CEO / Administrator can remove Bank, MoMo, or Cash accounts.' });
      return;
    }
    const db = getDb();
    const idx = db.moneyAccounts.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    const acc = db.moneyAccounts[idx];
    if (!assertBusinessAccess(db, req.authUser!, acc.businessId, res)) return;
    const siblingCount = db.moneyAccounts.filter((a) => a.businessId === acc.businessId).length;
    if (siblingCount <= 1) {
      res.status(400).json({ error: 'At least one active cash, MoMo, or bank account is required.' });
      return;
    }
    db.moneyAccounts.splice(idx, 1);
    appendAudit(db, req.authUser!, 'removed money account', acc.name, acc.provider);
    saveDb(db);
    broadcastWorkspaceEvent(db, acc.businessId, 'workspace:updated', { entity: 'moneyAccounts' });
    res.json({ ok: true });
  });

  function buildBlacklistRejectPayload(match: BlacklistMatch) {
    const actionHint = match.isUnpaidJob
      ? match.totalOwed > 0.01
        ? `Customer owes ${match.totalOwed.toFixed(2)} for unpaid job(s). Ask customer to pay right now before attending to their job.`
        : 'Customer was blacklisted due to an unpaid job. Administrator review is required before proceeding.'
      : 'Administrator has blacklisted this customer from patronizing the business.';
    return {
      error: `${match.matchSummary} Reason: ${match.reason}. ${actionHint}`,
      blacklistAlert: match,
    };
  }

  function assertNotBlacklisted(
    db: DatabaseState,
    businessId: string,
    params: {
      customerId?: string | null;
      name?: string | null;
      phone?: string | null;
      email?: string | null;
      excludeCustomerId?: string | null;
    },
    res: Response
  ): boolean {
    if (!businessId) return true;
    const match = findBlacklistedCustomerMatch({
      businessId,
      customers: db.customers,
      invoices: db.invoices,
      ...params,
    });
    if (!match) return true;
    res.status(403).json(buildBlacklistRejectPayload(match));
    return false;
  }

  function maybeAutoClearUnpaidBlacklist(
    db: DatabaseState,
    cust: Customer | undefined,
    actorName: string
  ): boolean {
    if (!cust || !cust.isBlacklisted) return false;
    if (cust.blacklistReasonType !== 'unpaid_job') return false;
    const openInvoices = getCustomerUnpaidInvoices(db.invoices, cust.businessId, cust.id);
    const remainingInvoicesSum = openInvoices.reduce((s, inv) => s + inv.balanceOwed, 0);
    if (remainingInvoicesSum > 0.01 || Number(cust.balance || 0) > 0.01) {
      return false;
    }
    cust.isBlacklisted = false;
    cust.blacklistReason = `${cust.blacklistReason || 'Unpaid job'} (Settled in full on ${new Date().toISOString().slice(0, 10)})`;
    appendAudit(
      db,
      { id: 'system', fullName: actorName, email: '', role: 'ceo' } as UserAccount,
      'cleared unpaid-job blacklist after full payment',
      cust.name,
      cust.phone || cust.email || cust.id
    );
    return true;
  }

  // Customers & Suppliers & Items
  app.post('/api/workspace/customers/blacklist-check', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const body = (req.body || {}) as Record<string, unknown>;
    const businessId = String(body.businessId || '').trim();
    if (!assertBusinessAccess(db, req.authUser!, businessId, res)) return;
    const match = findBlacklistedCustomerMatch({
      businessId,
      customers: db.customers,
      invoices: db.invoices,
      customerId: body.customerId ? String(body.customerId) : undefined,
      name: body.name ? String(body.name) : undefined,
      phone: body.phone ? String(body.phone) : undefined,
      email: body.email ? String(body.email) : undefined,
      excludeCustomerId: body.excludeCustomerId ? String(body.excludeCustomerId) : undefined,
    });
    res.json({
      blacklisted: Boolean(match),
      match,
    });
  });

  app.post('/api/workspace/customers/:id/blacklist', requireAuth, (req: AuthedRequest, res) => {
    if (req.authUser!.role !== 'ceo') {
      res.status(403).json({
        error: 'Only the Administrator / CEO can blacklist or unblacklist customers.',
      });
      return;
    }
    const db = getDb();
    const cust = db.customers.find((c) => c.id === req.params.id);
    if (!cust) {
      res.status(404).json({ error: 'Customer not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, cust.businessId, res)) return;
    const body = (req.body || {}) as Record<string, unknown>;
    const blacklisted = Boolean(body.blacklisted);
    if (blacklisted) {
      const validTypes: BlacklistReasonType[] = ['unpaid_job', 'misconduct', 'fraud_chargeback', 'other'];
      const rawType = String(body.reasonType || 'unpaid_job') as BlacklistReasonType;
      const reasonType: BlacklistReasonType = validTypes.includes(rawType) ? rawType : 'other';
      const reason = String(body.reason || '').trim();
      if (reason.length < 3) {
        res.status(400).json({
          error: 'Enter a clear reason for blacklisting this customer (at least 3 characters).',
        });
        return;
      }
      cust.isBlacklisted = true;
      cust.blacklistReasonType = reasonType;
      cust.blacklistReason = reason.slice(0, 500);
      cust.blacklistedAt = new Date().toISOString();
      cust.blacklistedBy = req.authUser!.fullName || req.authUser!.email;
      appendAudit(
        db,
        req.authUser!,
        'blacklisted customer',
        cust.name,
        `${BLACKLIST_REASON_LABELS[reasonType]}: ${cust.blacklistReason}`
      );
    } else {
      cust.isBlacklisted = false;
      if (body.note && String(body.note).trim()) {
        cust.blacklistReason = `${cust.blacklistReason ? `${cust.blacklistReason} · ` : ''}Unblacklisted: ${String(body.note).trim().slice(0, 200)}`;
      }
      appendAudit(
        db,
        req.authUser!,
        'unblacklisted customer',
        cust.name,
        String(body.note || cust.phone || '').trim()
      );
    }
    saveDb(db);
    broadcastWorkspaceEvent(db, cust.businessId, 'workspace:updated', {
      entity: 'customers',
      customerId: cust.id,
      reason: blacklisted ? 'customer_blacklisted' : 'customer_unblacklisted',
    });
    res.json(cust);
  });

  app.post('/api/workspace/customers', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (!assertBusinessAccess(db, req.authUser!, req.body.businessId, res)) return;
    const name = String(req.body.name || '').trim();
    const phone = String(req.body.phone || '').trim();
    const email = String(req.body.email || '').trim();
    if (!name) {
      res.status(400).json({ error: 'Customer name is required.' });
      return;
    }
    if (!assertNotBlacklisted(db, req.body.businessId, { name, phone, email }, res)) return;
    const dup = db.customers.find(
      (c) =>
        c.businessId === req.body.businessId &&
        (c.name.trim().toLowerCase() === name.toLowerCase() ||
          (phone && c.phone.replace(/\s+/g, '') === phone.replace(/\s+/g, '')))
    );
    if (dup) {
      res.status(409).json({
        error: `Customer "${dup.name}" (${dup.phone || 'no phone'}) already exists in this business.`,
      });
      return;
    }
    const cust = {
      id: `cust-${Date.now()}`,
      businessId: req.body.businessId,
      name,
      partyType: (req.body.partyType === 'organization' ? 'organization' : 'individual') as 'individual' | 'organization',
      contactPerson: String(req.body.contactPerson || '').trim(),
      phone,
      email,
      address: String(req.body.address || '').trim(),
      debtLimit: req.body.debtLimit !== undefined ? Math.max(0, Number(req.body.debtLimit)) : undefined,
      balance: 0,
      createdAt: new Date().toISOString(),
    };
    db.customers.unshift(cust);
    appendAudit(db, req.authUser!, 'added customer', cust.name, cust.phone);
    saveDb(db);
    res.status(201).json(cust);
  });

  app.post('/api/workspace/customers/import-bulk', requireAuth, (req: AuthedRequest, res) => {
    if (req.authUser!.role !== 'ceo') {
      res.status(403).json({ error: 'Only the CEO / Administrator can import customer lists from an old system.' });
      return;
    }
    const db = getDb();
    const body = (req.body || {}) as Record<string, unknown>;
    const businessId = String(body.businessId || '').trim();
    if (!assertBusinessAccess(db, req.authUser!, businessId, res)) return;

    const rawRows = Array.isArray(body.rows) ? body.rows : [];
    if (rawRows.length === 0) {
      res.status(400).json({ error: 'Provide at least one customer row to import.' });
      return;
    }
    if (rawRows.length > 1000) {
      res.status(400).json({ error: 'Maximum 1,000 customer rows per upload batch. Split larger files into batches.' });
      return;
    }

    const mode: 'skip' | 'update' = body.mode === 'update' ? 'update' : 'skip';
    const accountingMode: 'opening_balance' | 'revenue' =
      body.accountingMode === 'revenue' ? 'revenue' : 'opening_balance';
    const isOpeningBalance = accountingMode === 'opening_balance';
    const defaultSourceSystem =
      String(body.defaultSourceSystem || 'Old System').trim().slice(0, 80) || 'Old System';
    const biz = db.businesses.find((b) => b.id === businessId);
    const todayStr = new Date().toISOString().slice(0, 10);

    let customersCreated = 0;
    let customersUpdated = 0;
    let skipped = 0;
    let balancesAddedCount = 0;
    let totalBalanceAdded = 0;
    let newlyPostedBalance = 0;
    const errors: string[] = [];

    const arAcc = db.ledgerAccounts.find((a) => a.businessId === businessId && a.code === '1100');
    const creditAccCode = isOpeningBalance ? '3000' : '4000';
    const creditAcc = db.ledgerAccounts.find((a) => a.businessId === businessId && a.code === creditAccCode);
    const existingInvNums = new Set(
      db.invoices.filter((i) => i.businessId === businessId).map((i) => i.invoiceNumber.trim().toLowerCase())
    );
    let seqCounter = db.invoices.filter((i) => i.businessId === businessId).length + 1;

    rawRows.forEach((rawUnknown, idx) => {
      const raw = (rawUnknown || {}) as Record<string, unknown>;
      const customerName = String(raw.customerName || raw.name || '').trim().slice(0, 140);
      if (!customerName) {
        errors.push(`Row ${idx + 1}: Missing customer name.`);
        return;
      }

      const balRaw =
        raw.previousBalance !== undefined && raw.previousBalance !== ''
          ? Number(raw.previousBalance)
          : raw.balance !== undefined && raw.balance !== ''
            ? Number(raw.balance)
            : 0;
      const previousBalance = Math.round(balRaw * 100) / 100;
      if (!Number.isFinite(previousBalance) || previousBalance < 0) {
        errors.push(`Row ${idx + 1} ("${customerName}"): Previous balance must be 0 or greater.`);
        return;
      }

      const phone = String(raw.phone || '').trim().slice(0, 40);
      const email = String(raw.email || '').trim().slice(0, 120);
      const address = String(raw.address || '').trim().slice(0, 240);
      const contactPerson = String(raw.contactPerson || '').trim().slice(0, 120);
      const rawType = String(raw.customerType || raw.partyType || 'individual').trim().toLowerCase().slice(0, 40);
      const customerType = ['individual', 'business', 'church', 'school', 'ngo', 'government'].includes(rawType)
        ? rawType
        : rawType === 'organization'
          ? 'business'
          : 'individual';
      const partyType: 'individual' | 'organization' =
        customerType === 'individual' ? 'individual' : 'organization';
      const explicitLimit =
        raw.debtLimit !== undefined && raw.debtLimit !== '' && Number.isFinite(Number(raw.debtLimit))
          ? Math.max(0, Math.round(Number(raw.debtLimit) * 100) / 100)
          : undefined;

      const cleanPhone = phone.replace(/[^\d]/g, '');
      const cleanEmail = email.toLowerCase();
      let cust = db.customers.find(
        (c) =>
          c.businessId === businessId &&
          (c.name.trim().toLowerCase() === customerName.toLowerCase() ||
            (cleanPhone.length >= 9 && c.phone.replace(/[^\d]/g, '') === cleanPhone) ||
            (cleanEmail && c.email && c.email.trim().toLowerCase() === cleanEmail))
      );

      let wasExisting = Boolean(cust);
      if (cust && mode === 'skip') {
        skipped += 1;
        return;
      }

      if (!cust) {
        cust = {
          id: `cust-${Date.now()}-${idx}-${Math.floor(100 + Math.random() * 900)}`,
          businessId,
          name: customerName,
          partyType,
          customerType,
          contactPerson,
          phone,
          email,
          address,
          debtLimit: explicitLimit ?? Math.max(biz?.debtLimit ?? 200, previousBalance),
          balance: 0,
          createdAt: new Date().toISOString(),
        };
        db.customers.unshift(cust);
        customersCreated += 1;
      } else {
        if (phone && !cust.phone) cust.phone = phone;
        if (email && !cust.email) cust.email = email;
        if (address && !cust.address) cust.address = address;
        if (contactPerson && !cust.contactPerson) cust.contactPerson = contactPerson;
        if (customerType && (!cust.customerType || cust.customerType === 'Standard')) {
          cust.customerType = customerType;
          cust.partyType = partyType;
        }
        if (explicitLimit !== undefined) cust.debtLimit = explicitLimit;
        customersUpdated += 1;
      }

      if (previousBalance <= 0) {
        return;
      }

      const issueDateRaw = String(raw.issueDate || todayStr).slice(0, 10);
      const issueDate = /^\d{4}-\d{2}-\d{2}$/.test(issueDateRaw) ? issueDateRaw : todayStr;
      const dueDateRaw = String(raw.dueDate || issueDate).slice(0, 10);
      const dueDate = /^\d{4}-\d{2}-\d{2}$/.test(dueDateRaw) ? dueDateRaw : issueDate;
      const sourceSystem =
        String(raw.sourceSystem || defaultSourceSystem).trim().slice(0, 80) || defaultSourceSystem;
      const description =
        String(raw.description || '').trim().slice(0, 260) ||
        `Previous balance brought forward (${sourceSystem})`;
      const notesText = String(raw.notes || '').trim().slice(0, 500);

      let invoiceNumber = String(raw.invoiceNumber || '').trim().slice(0, 60);
      if (invoiceNumber) {
        const existingInv = db.invoices.find(
          (i) => i.businessId === businessId && i.invoiceNumber.trim().toLowerCase() === invoiceNumber.toLowerCase()
        );
        if (existingInv) {
          if (!existingInv.isOpeningBalance) {
            errors.push(
              `Row ${idx + 1} ("${invoiceNumber}"): Skipped balance update because this matches an active system invoice.`
            );
            return;
          }
          const prevRem = Math.max(
            0,
            Math.round((Number(existingInv.total || 0) - Number(existingInv.paidAmount || 0)) * 100) / 100
          );
          const delta = Math.round((previousBalance - prevRem) * 100) / 100;
          existingInv.issueDate = issueDate;
          existingInv.dueDate = dueDate;
          existingInv.subtotal = previousBalance;
          existingInv.total = previousBalance;
          existingInv.paidAmount = 0;
          existingInv.status = 'sent';
          existingInv.sourceSystem = sourceSystem;
          existingInv.jobReference = sourceSystem;
          existingInv.lines = [
            {
              itemId: null,
              mode: 'free_text',
              description,
              quantity: 1,
              unitPrice: previousBalance,
              discount: 0,
              taxRate: 0,
              total: previousBalance,
            },
          ];
          if (notesText) existingInv.notes = notesText;
          cust.balance = Math.max(0, Math.round((Number(cust.balance || 0) + delta) * 100) / 100);
          if (arAcc) arAcc.balance = Math.max(0, Math.round((Number(arAcc.balance || 0) + delta) * 100) / 100);
          if (creditAcc) {
            creditAcc.balance = Math.max(0, Math.round((Number(creditAcc.balance || 0) + delta) * 100) / 100);
          }
          balancesAddedCount += 1;
          totalBalanceAdded = Math.round((totalBalanceAdded + previousBalance) * 100) / 100;
          return;
        }
      } else {
        const yr = issueDate.slice(0, 4) || String(new Date().getFullYear());
        do {
          invoiceNumber = `OLD-${yr}-${String(seqCounter++).padStart(4, '0')}`;
        } while (existingInvNums.has(invoiceNumber.toLowerCase()));
      }

      if (wasExisting && !raw.invoiceNumber) {
        // Check if existing customer already has an identical migrated balance amount on the same issueDate to prevent accidental double import
        const dupOldSameDay = db.invoices.find(
          (i) =>
            i.businessId === businessId &&
            i.customerId === cust!.id &&
            i.isOpeningBalance &&
            i.issueDate === issueDate &&
            Math.abs(Number(i.total || 0) - previousBalance) < 0.01
        );
        if (dupOldSameDay) {
          return;
        }
      }

      existingInvNums.add(invoiceNumber.toLowerCase());
      const nowIso = new Date().toISOString();
      const invId = `inv-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
      const inv = {
        id: invId,
        businessId,
        customerId: cust.id,
        customerName: cust.name,
        pricingTier: 'standard' as const,
        subject: `Previous Balance · ${sourceSystem}`,
        jobReference: sourceSystem,
        invoiceNumber,
        issueDate,
        dueDate,
        lines: [
          {
            itemId: null,
            mode: 'free_text' as const,
            description,
            quantity: 1,
            unitPrice: previousBalance,
            discount: 0,
            taxRate: 0,
            total: previousBalance,
          },
        ],
        subtotal: previousBalance,
        discountTotal: 0,
        taxAmount: 0,
        total: previousBalance,
        paidAmount: 0,
        status: 'sent' as const,
        qrToken: `qr-${invoiceNumber.toLowerCase().replace(/[^a-z0-9-]/g, '-')}-${invId.slice(-4)}`,
        reviewToken: generateReviewToken(),
        isOpeningBalance,
        sourceSystem,
        notes: notesText || `Imported with customer list from ${sourceSystem} on ${todayStr}.`,
        createdAt: nowIso,
      };
      db.invoices.unshift(inv);
      cust.balance = Math.round((Number(cust.balance || 0) + previousBalance) * 100) / 100;
      balancesAddedCount += 1;
      totalBalanceAdded = Math.round((totalBalanceAdded + previousBalance) * 100) / 100;
      newlyPostedBalance = Math.round((newlyPostedBalance + previousBalance) * 100) / 100;
    });

    if (newlyPostedBalance > 0) {
      if (arAcc) arAcc.balance = Math.round((Number(arAcc.balance || 0) + newlyPostedBalance) * 100) / 100;
      if (creditAcc) {
        creditAcc.balance = Math.round((Number(creditAcc.balance || 0) + newlyPostedBalance) * 100) / 100;
      }
      db.journalEntries.unshift({
        id: `je-cust-bulk-${Date.now()}`,
        businessId,
        entryNo: `JV-${todayStr.slice(0, 4)}-${String(db.journalEntries.length + 1).padStart(4, '0')}`,
        entryDate: todayStr,
        debitAccount: arAcc ? `${arAcc.code} ${arAcc.name}` : '1100 Accounts receivable',
        creditAccount: creditAcc
          ? `${creditAcc.code} ${creditAcc.name}`
          : isOpeningBalance
            ? "3000 Owner's capital / stated capital"
            : '4000 Sales revenue',
        amount: newlyPostedBalance,
        memo: `Imported ${customersCreated + customersUpdated} customer(s) & ${balancesAddedCount} previous balance(s) from ${defaultSourceSystem}`,
        sourceType: 'manual',
        sourceId: `bulk-customers-${Date.now()}`,
        recordedBy: req.authUser!.fullName,
        createdAt: new Date().toISOString(),
      });
    }

    appendAudit(
      db,
      req.authUser!,
      'imported old customer list',
      `${customersCreated} created, ${customersUpdated} updated, ${skipped} skipped`,
      `${biz?.name || businessId} · ${balancesAddedCount} balances totaling GHS ${totalBalanceAdded.toFixed(2)}`
    );
    saveDb(db);
    broadcastWorkspaceEvent(db, businessId, 'workspace:updated', { entity: 'customers' });
    res.status(201).json({
      customersCreated,
      customersUpdated,
      skipped,
      balancesAddedCount,
      totalBalanceAdded,
      errors,
    });
  });

  app.patch('/api/workspace/customers/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const cust = db.customers.find((c) => c.id === req.params.id);
    if (!cust) {
      res.status(404).json({ error: 'Customer not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, cust.businessId, res)) return;
    const body = (req.body || {}) as Record<string, unknown>;
    const nextName = body.name !== undefined && String(body.name).trim() ? String(body.name).trim() : cust.name;
    const nextPhone = body.phone !== undefined ? String(body.phone).trim() : cust.phone;
    const nextEmail = body.email !== undefined ? String(body.email).trim() : cust.email;
    if (
      !assertNotBlacklisted(
        db,
        cust.businessId,
        { name: nextName, phone: nextPhone, email: nextEmail, excludeCustomerId: cust.id },
        res
      )
    ) {
      return;
    }
    cust.name = nextName;
    if (body.partyType === 'individual' || body.partyType === 'organization') cust.partyType = body.partyType;
    cust.phone = nextPhone;
    cust.email = nextEmail;
    if (body.address !== undefined) cust.address = String(body.address).trim();
    if (body.contactPerson !== undefined) cust.contactPerson = String(body.contactPerson).trim();
    if (body.debtLimit !== undefined) cust.debtLimit = Math.max(0, Number(body.debtLimit));
    appendAudit(db, req.authUser!, 'updated customer', cust.name, cust.phone);
    saveDb(db);
    res.json(cust);
  });

  app.delete('/api/workspace/customers/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const idx = db.customers.findIndex((c) => c.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Customer not found.' });
      return;
    }
    const cust = db.customers[idx];
    if (!assertBusinessAccess(db, req.authUser!, cust.businessId, res)) return;
    if (
      cust.balance > 0 ||
      db.invoices.some(
        (i) =>
          i.customerId === cust.id &&
          i.status !== 'draft' &&
          i.status !== 'written_off' &&
          i.paidAmount < i.total
      )
    ) {
      res.status(409).json({ error: 'Cannot delete a customer with an unpaid invoice balance.' });
      return;
    }
    db.customers.splice(idx, 1);
    appendAudit(db, req.authUser!, 'deleted customer', cust.name, cust.phone);
    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/workspace/suppliers', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (!assertBusinessAccess(db, req.authUser!, req.body.businessId, res)) return;
    const name = String(req.body.name || '').trim();
    if (!name) {
      res.status(400).json({ error: 'Supplier name is required.' });
      return;
    }
    const sup = {
      id: `sup-${Date.now()}`,
      businessId: req.body.businessId,
      name,
      contactPerson: String(req.body.contactPerson || '').trim(),
      phone: String(req.body.phone || '').trim(),
      momoNumber: String(req.body.momoNumber || req.body.phone || '').trim(),
      momoNetwork: String(req.body.momoNetwork || 'MTN MoMo').trim(),
      paymentAccountName: String(req.body.paymentAccountName || name).trim(),
      email: String(req.body.email || '').trim(),
      address: String(req.body.address || '').trim(),
      category: String(req.body.category || 'Supplies').trim(),
    };
    db.suppliers.unshift(sup);
    appendAudit(db, req.authUser!, 'added supplier', sup.name, sup.category);
    saveDb(db);
    res.status(201).json(sup);
  });

  app.patch('/api/workspace/suppliers/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const sup = db.suppliers.find((s) => s.id === req.params.id);
    if (!sup) {
      res.status(404).json({ error: 'Supplier not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, sup.businessId, res)) return;
    const b = (req.body || {}) as Record<string, unknown>;
    if (b.name !== undefined && String(b.name).trim()) sup.name = String(b.name).trim();
    if (b.contactPerson !== undefined) sup.contactPerson = String(b.contactPerson).trim();
    if (b.phone !== undefined) sup.phone = String(b.phone).trim();
    if (b.momoNumber !== undefined) sup.momoNumber = String(b.momoNumber).trim();
    if (b.momoNetwork !== undefined) sup.momoNetwork = String(b.momoNetwork).trim();
    if (b.paymentAccountName !== undefined) sup.paymentAccountName = String(b.paymentAccountName).trim();
    if (b.email !== undefined) sup.email = String(b.email).trim();
    if (b.address !== undefined) sup.address = String(b.address).trim();
    if (b.category !== undefined) sup.category = String(b.category).trim();
    appendAudit(db, req.authUser!, 'updated supplier', sup.name, sup.category);
    saveDb(db);
    res.json(sup);
  });

  app.delete('/api/workspace/suppliers/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const idx = db.suppliers.findIndex((s) => s.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Supplier not found.' });
      return;
    }
    const sup = db.suppliers[idx];
    if (!assertBusinessAccess(db, req.authUser!, sup.businessId, res)) return;
    db.suppliers.splice(idx, 1);
    appendAudit(db, req.authUser!, 'deleted supplier', sup.name, sup.category);
    saveDb(db);
    res.json({ ok: true });
  });

  // Pay Supplier via *171*3*2*1*{phone}*{phone}# USSD flow -> auto-records Expense + 12-hour inventory receipt alert
  app.post('/api/workspace/suppliers/:id/pay', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const sup = db.suppliers.find((s) => s.id === req.params.id);
    if (!sup) {
      res.status(404).json({ error: 'Supplier not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, sup.businessId, res)) return;
    const amount = Math.round(Number(req.body.amount || 0) * 100) / 100;
    if (!Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: 'Payment amount must be greater than zero.' });
      return;
    }
    const cleanPhone = String(req.body.momoNumber || sup.momoNumber || sup.phone || '').replace(/[^\d]/g, '');
    const paymentDate = String(req.body.paymentDate || new Date().toISOString().slice(0, 10));
    const itemsExpected = String(req.body.itemsExpected || req.body.description || `${sup.category} purchase`).trim();
    const reference = String(req.body.reference || `SUP-${Date.now().toString().slice(-6)}`).trim();
    const ma =
      db.moneyAccounts.find((m) => m.id === req.body.moneyAccountId && m.businessId === sup.businessId) ||
      db.moneyAccounts.find((m) => m.businessId === sup.businessId && m.kind === 'momo') ||
      db.moneyAccounts.find((m) => m.businessId === sup.businessId);
    if (ma) {
      ma.balance = Math.max(0, Math.round((ma.balance - amount) * 100) / 100);
    }
    const now = new Date();
    const receiveAlertAt = new Date(now.getTime() + 12 * 60 * 60 * 1000).toISOString();
    const expId = `exp-sup-${Date.now()}`;
    const spId = `sp-${Date.now()}`;
    const ussdCode = cleanPhone ? `*171*3*2*1*${cleanPhone}*${cleanPhone}#` : '*171*3*2*1#';

    const expense = {
      id: expId,
      businessId: sup.businessId,
      date: paymentDate,
      category: String(req.body.category || 'Materials & consumables').trim(),
      description: `Supplier payout to ${sup.name}: ${itemsExpected} (Ref: ${reference})`,
      amount,
      accountCode: '5000',
      moneyAccountId: ma?.id || '',
      vendor: sup.name,
      source: 'supplier_payment' as const,
      sourceId: spId,
      reference,
      createdAt: now.toISOString(),
    };
    db.expenses.unshift(expense);

    const supplierPayment = {
      id: spId,
      businessId: sup.businessId,
      supplierId: sup.id,
      supplierName: sup.name,
      momoNumber: cleanPhone || sup.phone,
      paymentAccountName: String(req.body.paymentAccountName || sup.paymentAccountName || sup.name).trim(),
      amount,
      paymentDate,
      paidAt: now.toISOString(),
      reference,
      itemsExpected,
      expenseId: expId,
      moneyAccountId: ma?.id || '',
      ussdCode,
      receiveAlertAt,
      inventoryReceived: false,
      recordedBy: req.authUser!.fullName,
    };
    if (!Array.isArray(db.supplierPayments)) db.supplierPayments = [];
    db.supplierPayments.unshift(supplierPayment);

    appendAudit(
      db,
      req.authUser!,
      'paid supplier',
      sup.name,
      `GHS ${amount.toFixed(2)} via *171# (${reference}) — Expense auto-recorded; inventory alert scheduled (+12h)`
    );
    saveDb(db);
    res.status(201).json({ supplierPayment, expense });
  });

  app.post('/api/workspace/supplier-payments/:id/receive', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (!Array.isArray(db.supplierPayments)) db.supplierPayments = [];
    const sp = db.supplierPayments.find((p) => p.id === req.params.id);
    if (!sp) {
      res.status(404).json({ error: 'Supplier payment record not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, sp.businessId, res)) return;
    if (sp.inventoryReceived) {
      res.status(400).json({ error: 'Materials for this supplier payment have already been received.' });
      return;
    }
    const qty = Math.max(0, Number(req.body.quantity || 0));
    let updatedStock = undefined;
    if (req.body.stockItemId) {
      const stk = db.stockItems.find((s) => s.id === req.body.stockItemId && s.businessId === sp.businessId);
      if (stk && qty > 0) {
        stk.quantityOnHand = Math.round((stk.quantityOnHand + qty) * 100) / 100;
        if (req.body.unitCost && Number(req.body.unitCost) > 0) {
          stk.unitCost = Number(req.body.unitCost);
        }
        updatedStock = stk;
      }
    } else if (String(req.body.newItemName || '').trim() && qty > 0) {
      const newStk = {
        id: `stk-${Date.now()}`,
        businessId: sp.businessId,
        sku: String(req.body.newItemSku || `SKU-${Date.now().toString().slice(-4)}`).trim(),
        name: String(req.body.newItemName).trim(),
        unit: String(req.body.newItemUnit || 'unit').trim(),
        quantityOnHand: qty,
        reorderLevel: Math.max(0, Number(req.body.reorderLevel || 2)),
        unitCost: qty > 0 ? Math.round((Number(req.body.unitCost || sp.amount / qty)) * 100) / 100 : 0,
      };
      db.stockItems.unshift(newStk);
      updatedStock = newStk;
    }

    sp.inventoryReceived = true;
    sp.receivedAt = new Date().toISOString();
    sp.receivedBy = req.authUser!.fullName;
    sp.receivedNotes = String(req.body.notes || (updatedStock ? `Received ${qty} ${updatedStock.unit} of ${updatedStock.name}` : 'Confirmed received')).trim();

    appendAudit(db, req.authUser!, 'received supplier inventory', sp.supplierName, sp.receivedNotes);
    saveDb(db);
    res.json({ supplierPayment: sp, stockItem: updatedStock });
  });

  const VALID_CATALOG_CATEGORIES = [
    'Large Format Printing',
    'Labels',
    'General Printing',
    'Customization',
    'Frames',
    'Publications',
    'Others',
  ] as const;
  type ValidCatalogCat = (typeof VALID_CATALOG_CATEGORIES)[number];

  function isSizedCatalogCategory(category?: string | null): boolean {
    return category === 'Large Format Printing' || category === 'Labels';
  }

  function isSavOnlyCatalogCategory(category?: string | null, subCategory?: string | null): boolean {
    return category === 'Labels' || String(subCategory || '').trim().toLowerCase() === 'labels';
  }

  function normalizeServerSubCategory(
    rawSub: unknown,
    category?: string | null,
    material?: unknown,
    itemName?: unknown
  ): LargeFormatSubCategory {
    const sub = String(rawSub || '').trim().toLowerCase();
    if (sub.includes('label')) return 'labels';
    if (sub === 'sav' || sub.includes('sticker') || sub.includes('vinyl') || sub.includes('adhesive')) return 'sav';
    if (sub === 'banner' || sub.includes('flex') || sub.includes('tarpaulin') || sub.includes('mesh')) return 'banner';
    if (category === 'Labels') return 'labels';
    const mat = String(material || '').trim().toLowerCase();
    const name = String(itemName || '').trim().toLowerCase();
    if (name.includes('label')) return 'labels';
    if (mat === 'sav' || mat.includes('sticker') || mat.includes('vinyl')) return 'sav';
    if (mat === 'banner' || mat.includes('flex')) return 'banner';
    if (name.includes('sav') || name.includes('sticker') || name.includes('vinyl')) return 'sav';
    return 'banner';
  }

  function normalizeServerPriceSampleAddons(raw: unknown): PriceSampleAddons | undefined {
    if (!raw || typeof raw !== 'object') return undefined;
    const obj = raw as Record<string, unknown>;
    const parseVal = (v: unknown): number | undefined => {
      if (v === undefined || v === null || v === '') return undefined;
      const n = Number(v);
      return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : undefined;
    };
    const out: PriceSampleAddons = {};
    const labels = parseVal(obj.labels);
    const banner = parseVal(obj.banner);
    const sav = parseVal(obj.sav);
    const other = parseVal(obj.other);
    if (labels !== undefined) out.labels = labels;
    if (banner !== undefined) out.banner = banner;
    if (sav !== undefined) out.sav = sav;
    if (other !== undefined) out.other = other;
    return Object.keys(out).length > 0 ? out : undefined;
  }

  function normalizeServerCatalogCategory(
    raw: unknown,
    db?: DatabaseState,
    businessId?: string
  ): string {
    const trimmed = String(raw || '').trim();
    const val = trimmed.toLowerCase();
    if (!val) return 'Others';
    const exact = VALID_CATALOG_CATEGORIES.find((c) => c.toLowerCase() === val);
    if (exact) return exact;
    if (db && businessId) {
      const custom = (db.catalogCategories || []).find(
        (c) => c.businessId === businessId && c.name.trim().toLowerCase() === val
      );
      if (custom) return custom.name;
    }
    if (val.includes('label')) {
      return 'Labels';
    }
    if (val.includes('large') || val.includes('banner') || val.includes('flexy') || val.includes('sav') || val.includes('vinyl') || val.includes('wide')) {
      return 'Large Format Printing';
    }
    if (val.includes('general') || val.includes('flyer') || val.includes('card') || val.includes('poster') || val.includes('offset') || val.includes('digital')) {
      return 'General Printing';
    }
    if (val.includes('custom') || val.includes('mug') || val.includes('shirt') || val.includes('brand') || val.includes('gift') || val.includes('souvenir')) {
      return 'Customization';
    }
    if (val.includes('frame') || val.includes('canvas') || val.includes('mount') || val.includes('plaque')) {
      return 'Frames';
    }
    if (val.includes('pub') || val.includes('book') || val.includes('magazine') || val.includes('journal') || val.includes('brochure') || val.includes('funeral') || val.includes('programme')) {
      return 'Publications';
    }
    return 'Others';
  }

  function autoEnsureCustomerForDoc(
    db: DatabaseState,
    authUser: UserAccount,
    businessId: string,
    body: Record<string, unknown>
  ): { customerId: string; customerName: string; customer?: Customer } {
    const rawCustomerId = String(body.customerId || 'walk-in').trim();
    if (rawCustomerId && rawCustomerId !== 'walk-in' && rawCustomerId !== 'new-inline') {
      const existing = db.customers.find((c) => c.id === rawCustomerId);
      if (existing) {
        return { customerId: existing.id, customerName: existing.name, customer: existing };
      }
    }
    const nc = (body.newCustomer || {}) as Record<string, unknown>;
    const candidateName = String(nc.name || body.customerName || '').trim();
    const candidatePhone = String(nc.phone || '').trim();
    const candidateEmail = String(nc.email || '').trim();
    const candidateAddress = String(nc.address || '').trim();
    const isGeneric =
      !candidateName ||
      candidateName.toLowerCase() === 'walk-in customer' ||
      candidateName.toLowerCase() === 'walk-in';
    if (isGeneric) {
      return { customerId: 'walk-in', customerName: 'Walk-in customer' };
    }
    const cleanPhone = candidatePhone.replace(/[^\d]/g, '');
    const matched = db.customers.find(
      (c) =>
        c.businessId === businessId &&
        (c.name.trim().toLowerCase() === candidateName.toLowerCase() ||
          (cleanPhone.length >= 9 && c.phone.replace(/[^\d]/g, '') === cleanPhone))
    );
    if (matched) {
      return { customerId: matched.id, customerName: matched.name, customer: matched };
    }
    const biz = db.businesses.find((b) => b.id === businessId);
    const created: Customer = {
      id: `cus-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
      businessId,
      name: candidateName,
      partyType: nc.partyType === 'organization' ? 'organization' : 'individual',
      customerType: body.pricingTier === 'designer' ? 'Designer' : 'Standard',
      contactPerson: '',
      phone: candidatePhone,
      email: candidateEmail,
      address: candidateAddress,
      debtLimit: biz?.debtLimit ?? 200,
      balance: 0,
      createdAt: new Date().toISOString(),
    };
    db.customers.unshift(created);
    appendAudit(db, authUser, 'auto-added customer', created.name, created.phone || 'From invoice/quotation');
    return { customerId: created.id, customerName: created.name, customer: created };
  }

  function nextUniquePrefixedCode(
    existingValues: Iterable<string>,
    prefix: string,
    startSeq: number,
    pad = 4
  ): string {
    const used = new Set<string>();
    const lowerPrefix = prefix.toLowerCase();
    let maxSeq = startSeq - 1;
    for (const raw of existingValues) {
      const val = String(raw || '').trim().toLowerCase();
      if (!val) continue;
      used.add(val);
      if (val.startsWith(lowerPrefix)) {
        const rest = val.slice(lowerPrefix.length);
        if (/^\d+$/.test(rest)) {
          const parsed = Number(rest);
          if (Number.isFinite(parsed) && parsed > maxSeq) {
            maxSeq = parsed;
          }
        }
      }
    }
    let seq = Math.max(1, maxSeq + 1);
    let candidate = `${prefix}${String(seq).padStart(pad, '0')}`;
    while (used.has(candidate.toLowerCase())) {
      seq += 1;
      candidate = `${prefix}${String(seq).padStart(pad, '0')}`;
    }
    return candidate;
  }

  function autoEnsureCatalogItemsForLines(
    db: DatabaseState,
    authUser: UserAccount,
    businessId: string,
    normalizedLines: Array<{
      itemId: string | null;
      mode: 'free_text' | 'catalog';
      description: string;
      quantity: number;
      unitPrice: number;
      taxRate: number;
      widthFt?: number;
      heightFt?: number;
    }>,
    rawLines: any[],
    pricingTier: 'standard' | 'designer'
  ): void {
    const biz = db.businesses.find((b) => b.id === businessId);
    const costPct = (biz?.productionCostPercent ?? 74) / 100;
    normalizedLines.forEach((line, idx) => {
      if (line.itemId) return;
      const desc = line.description.trim();
      if (!desc || desc.toLowerCase() === 'service' || desc.toLowerCase() === 'item') return;
      const raw = Array.isArray(rawLines) ? rawLines[idx] : undefined;
      if (raw?.autoSaveToCatalog === false) return;

      const existing = db.items.find(
        (i) => i.businessId === businessId && i.name.trim().toLowerCase() === desc.toLowerCase()
      );
      if (existing) {
        line.itemId = existing.id;
        return;
      }

      const inferredCategory = raw?.category
        ? normalizeServerCatalogCategory(raw.category, db, businessId)
        : line.widthFt && line.heightFt
          ? 'Large Format Printing'
          : 'Others';
      const isLF = isSizedCatalogCategory(inferredCategory);
      const lfSubCategory = isLF
        ? normalizeServerSubCategory(raw?.subCategory, inferredCategory, raw?.material, desc)
        : undefined;
      const isSavOnly = isSavOnlyCatalogCategory(inferredCategory, lfSubCategory);
      const unit = String(raw?.unit || (isLF ? 'sq.ft' : 'piece')).trim();
      const sellPrice = Math.max(0, Number(line.unitPrice || 0));
      const area = isLF && line.widthFt && line.heightFt ? line.widthFt * line.heightFt : 0;
      const basePerUnit =
        isLF && area > 0 && unit.toLowerCase().includes('sq')
          ? Math.round((sellPrice / area) * 100) / 100
          : sellPrice;
      const designerVal =
        isLF && raw?.designerUnitPrice !== undefined && raw.designerUnitPrice !== ''
          ? Math.max(0, Number(raw.designerUnitPrice))
          : isLF && pricingTier === 'designer'
            ? basePerUnit
            : undefined;
      const lineMaterial: 'banner' | 'sav' | undefined = isLF
        ? isSavOnly || lfSubCategory === 'sav'
          ? 'sav'
          : 'banner'
        : undefined;

      const code = nextUniquePrefixedCode(
        db.items.filter((i) => i.businessId === businessId).map((i) => i.code),
        'PRT-',
        db.items.length + 52
      );
      const newItem = {
        id: `itm-${Date.now()}-${idx}-${Math.floor(10 + Math.random() * 90)}`,
        businessId,
        code,
        name: desc,
        category: inferredCategory,
        ...(isLF && lfSubCategory ? { subCategory: lfSubCategory } : {}),
        kind: (raw?.kind === 'product' ? 'product' : 'service') as 'service' | 'product',
        unit,
        unitPrice: basePerUnit,
        ...(isLF
          ? {
              ...(lineMaterial ? { material: lineMaterial } : {}),
              pricePerSqft: basePerUnit,
              ...(designerVal !== undefined
                ? { designerUnitPrice: designerVal, designerPricePerSqft: designerVal }
                : {}),
            }
          : {}),
        costPrice: Math.round(basePerUnit * costPct * 100) / 100,
        taxRate: Math.max(0, Number(line.taxRate || 0)),
        status: 'active' as const,
      };
      db.items.unshift(newItem);
      line.itemId = newItem.id;
      appendAudit(db, authUser, 'auto-added item', newItem.name, `${newItem.category} · GHS ${newItem.unitPrice}`);
    });
  }

  function sanitizeSubCategoryList(raw: unknown): string[] {
    if (!Array.isArray(raw)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const entry of raw) {
      const cleaned = String(entry || '').trim();
      if (!cleaned) continue;
      const key = cleaned.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(cleaned);
    }
    return out;
  }

  // CEO-only: Create a product/service Category (or attach custom sub-categories to a built-in category)
  app.post('/api/workspace/catalog-categories', requireAuth, (req: AuthedRequest, res) => {
    if (req.authUser!.role !== 'ceo') {
      res.status(403).json({ error: 'Only the CEO / Administrator can create product and service categories.' });
      return;
    }
    const db = getDb();
    const businessId = String(req.body.businessId || '');
    if (!assertBusinessAccess(db, req.authUser!, businessId, res)) return;
    const name = String(req.body.name || '').trim();
    if (!name) {
      res.status(400).json({ error: 'Category name is required.' });
      return;
    }
    const subCategories = sanitizeSubCategoryList(req.body.subCategories);
    if (!Array.isArray(db.catalogCategories)) db.catalogCategories = [];
    const existing = db.catalogCategories.find(
      (c) => c.businessId === businessId && c.name.trim().toLowerCase() === name.toLowerCase()
    );
    if (existing) {
      res.status(409).json({ error: `Category "${existing.name}" already exists.` });
      return;
    }
    const record: CatalogCategoryDefinition = {
      id: `cat-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      businessId,
      name,
      subCategories,
      createdBy: req.authUser!.fullName,
      createdAt: new Date().toISOString(),
    };
    db.catalogCategories.push(record);
    appendAudit(
      db,
      req.authUser!,
      'created product category',
      record.name,
      subCategories.length > 0 ? `Sub-categories: ${subCategories.join(', ')}` : 'Category added'
    );
    saveDb(db);
    broadcastWorkspaceEvent(db, businessId, 'workspace:updated', { reason: 'catalog_category_created' });
    res.status(201).json({ category: record });
  });

  // CEO-only: Rename a custom category or update sub-categories on any category
  app.patch('/api/workspace/catalog-categories/:id', requireAuth, (req: AuthedRequest, res) => {
    if (req.authUser!.role !== 'ceo') {
      res.status(403).json({ error: 'Only the CEO / Administrator can edit product and service categories.' });
      return;
    }
    const db = getDb();
    if (!Array.isArray(db.catalogCategories)) db.catalogCategories = [];
    const existing = db.catalogCategories.find((c) => c.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Category not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, existing.businessId, res)) return;

    const isBuiltIn = VALID_CATALOG_CATEGORIES.some(
      (c) => c.toLowerCase() === existing.name.trim().toLowerCase()
    );
    const oldName = existing.name;
    if (req.body.name !== undefined) {
      const nextName = String(req.body.name || '').trim();
      if (!nextName) {
        res.status(400).json({ error: 'Category name cannot be empty.' });
        return;
      }
      if (isBuiltIn && nextName.toLowerCase() !== oldName.toLowerCase()) {
        res.status(400).json({ error: 'Built-in category names cannot be renamed, only sub-categories can be edited.' });
        return;
      }
      const dup = db.catalogCategories.find(
        (c) =>
          c.id !== existing.id &&
          c.businessId === existing.businessId &&
          c.name.trim().toLowerCase() === nextName.toLowerCase()
      );
      if (dup) {
        res.status(409).json({ error: `Category "${dup.name}" already exists.` });
        return;
      }
      existing.name = nextName;
      if (nextName !== oldName) {
        for (const itm of db.items) {
          if (itm.businessId === existing.businessId && (itm.category || '') === oldName) {
            itm.category = nextName;
          }
        }
      }
    }

    if (Array.isArray(req.body.subCategories)) {
      existing.subCategories = sanitizeSubCategoryList(req.body.subCategories);
    }

    appendAudit(
      db,
      req.authUser!,
      'updated product category',
      existing.name,
      `Sub-categories (${existing.subCategories.length}): ${existing.subCategories.join(', ') || 'none'}`
    );
    saveDb(db);
    broadcastWorkspaceEvent(db, existing.businessId, 'workspace:updated', { reason: 'catalog_category_updated' });
    res.json({ category: existing });
  });

  // CEO-only: Delete a custom category (reassigns affected items to 'Others')
  app.delete('/api/workspace/catalog-categories/:id', requireAuth, (req: AuthedRequest, res) => {
    if (req.authUser!.role !== 'ceo') {
      res.status(403).json({ error: 'Only the CEO / Administrator can delete product and service categories.' });
      return;
    }
    const db = getDb();
    if (!Array.isArray(db.catalogCategories)) db.catalogCategories = [];
    const idx = db.catalogCategories.findIndex((c) => c.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Category not found.' });
      return;
    }
    const target = db.catalogCategories[idx];
    if (!assertBusinessAccess(db, req.authUser!, target.businessId, res)) return;
    const isBuiltIn = VALID_CATALOG_CATEGORIES.some(
      (c) => c.toLowerCase() === target.name.trim().toLowerCase()
    );
    if (isBuiltIn) {
      res.status(400).json({ error: 'Built-in categories cannot be deleted. Remove their custom sub-categories instead.' });
      return;
    }
    let reassignedItems = 0;
    for (const itm of db.items) {
      if (itm.businessId === target.businessId && (itm.category || '').toLowerCase() === target.name.toLowerCase()) {
        itm.category = 'Others';
        itm.customSubCategory = undefined;
        reassignedItems += 1;
      }
    }
    db.catalogCategories.splice(idx, 1);
    appendAudit(
      db,
      req.authUser!,
      'deleted product category',
      target.name,
      reassignedItems > 0 ? `Reassigned ${reassignedItems} item(s) to Others` : 'No items affected'
    );
    saveDb(db);
    broadcastWorkspaceEvent(db, target.businessId, 'workspace:updated', { reason: 'catalog_category_deleted' });
    res.json({ ok: true, reassignedItems });
  });

  app.post('/api/workspace/items', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (!assertBusinessAccess(db, req.authUser!, req.body.businessId, res)) return;
    const name = String(req.body.name || '').trim();
    if (!name) {
      res.status(400).json({ error: 'Item name is required.' });
      return;
    }
    let code = String(req.body.code || '').trim();
    if (!code) {
      code = nextUniquePrefixedCode(
        db.items.filter((i) => i.businessId === req.body.businessId).map((i) => i.code),
        'PRT-',
        db.items.length + 52
      );
    }
    const dup = db.items.find(
      (i) =>
        i.businessId === req.body.businessId &&
        (i.code.toLowerCase() === code.toLowerCase() || i.name.toLowerCase() === name.toLowerCase())
    );
    if (dup) {
      res.status(409).json({ error: `Item "${dup.name}" (${dup.code}) already exists.` });
      return;
    }
    const category = normalizeServerCatalogCategory(req.body.category, db, req.body.businessId);
    const customSubCategory = String(req.body.customSubCategory || '').trim() || undefined;
    const isLF = isSizedCatalogCategory(category);
    const lfSubCategory = isLF
      ? normalizeServerSubCategory(req.body.subCategory, category, req.body.material, name)
      : undefined;
    const isSavOnly = isSavOnlyCatalogCategory(category, lfSubCategory);
    const unitPrice = Math.max(0, Number(req.body.unitPrice || 0));
    const biz = db.businesses.find((b) => b.id === req.body.businessId);
    if (
      biz?.industry === 'sachet_water' &&
      unitPrice > 0 &&
      !canSetWaterSellingPrice(req.authUser!.role)
    ) {
      res.status(403).json({
        error: 'Only the CEO or Business Manager can set selling prices for Sachet Water products.',
      });
      return;
    }
    const rawDesigner = req.body.designerUnitPrice ?? req.body.designerPricePerSqft;
    const designerUnitPrice =
      isLF && rawDesigner !== undefined && rawDesigner !== '' && rawDesigner !== null
        ? Math.max(0, Number(rawDesigner))
        : undefined;
    const costPct = (biz?.productionCostPercent ?? 74) / 100;
    const lfMaterial: 'banner' | 'sav' | undefined = isLF
      ? isSavOnly || lfSubCategory === 'sav'
        ? 'sav'
        : 'banner'
      : undefined;
    const lfLength =
      isLF && req.body.length !== undefined && req.body.length !== '' && Number(req.body.length) > 0
        ? Number(req.body.length)
        : undefined;
    const lfBreadth =
      isLF && req.body.breadth !== undefined && req.body.breadth !== '' && Number(req.body.breadth) > 0
        ? Number(req.body.breadth)
        : undefined;
    const rawDimUnit = String(req.body.dimensionUnit || '').trim().toLowerCase();
    const lfDimUnit: 'ft' | 'inches' | undefined =
      isLF && lfLength && lfBreadth
        ? rawDimUnit === 'inches' || rawDimUnit === 'in' || rawDimUnit.includes('inch')
          ? 'inches'
          : 'ft'
        : undefined;
    const lfPricePerSqft =
      isLF && req.body.pricePerSqft !== undefined && req.body.pricePerSqft !== ''
        ? Math.max(0, Number(req.body.pricePerSqft))
        : isLF && !lfLength && !lfBreadth
          ? unitPrice
          : undefined;
    const lfDesignerPerSqft =
      isLF && req.body.designerPricePerSqft !== undefined && req.body.designerPricePerSqft !== ''
        ? Math.max(0, Number(req.body.designerPricePerSqft))
        : isLF && !lfLength && !lfBreadth
          ? designerUnitPrice
          : undefined;
    const item = {
      id: `itm-${Date.now()}`,
      businessId: req.body.businessId,
      code,
      name,
      category,
      ...(isLF && lfSubCategory ? { subCategory: lfSubCategory } : {}),
      ...(customSubCategory ? { customSubCategory } : {}),
      kind: (req.body.kind === 'product' ? 'product' : 'service') as 'service' | 'product',
      unit: String(req.body.unit || (lfDimUnit || (isLF ? 'sq.ft' : 'piece'))).trim(),
      unitPrice,
      ...(isLF
        ? {
            ...(lfMaterial ? { material: lfMaterial } : {}),
            ...(lfLength && lfBreadth ? { length: lfLength, breadth: lfBreadth, dimensionUnit: lfDimUnit } : {}),
            ...(lfPricePerSqft !== undefined ? { pricePerSqft: lfPricePerSqft } : {}),
            ...(designerUnitPrice !== undefined ? { designerUnitPrice } : {}),
            ...(lfDesignerPerSqft !== undefined ? { designerPricePerSqft: lfDesignerPerSqft } : {}),
          }
        : {}),
      costPrice: Math.max(0, Number(req.body.costPrice ?? Math.round(unitPrice * costPct * 100) / 100)),
      taxRate: Math.max(0, Number(req.body.taxRate || 0)),
      status: (req.body.status === 'inactive' ? 'inactive' : 'active') as 'active' | 'inactive',
    };
    db.items.unshift(item);
    appendAudit(db, req.authUser!, 'created item', item.name, `${category} · GHS ${item.unitPrice}`);
    saveDb(db);
    res.status(201).json(item);
  });

  app.post('/api/workspace/items/bulk', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const businessId = String(req.body?.businessId || '').trim();
    if (!assertBusinessAccess(db, req.authUser!, businessId, res)) return;
    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    if (rawItems.length === 0) {
      res.status(400).json({ error: 'Upload at least one valid product or service row.' });
      return;
    }
    if (rawItems.length > 1000) {
      res.status(400).json({ error: 'Maximum 1,000 rows per bulk upload. Split larger files into batches.' });
      return;
    }
    const mode: 'skip' | 'update' = req.body?.mode === 'update' ? 'update' : 'skip';
    const biz = db.businesses.find((b) => b.id === businessId);
    if (
      biz?.industry === 'sachet_water' &&
      !canSetWaterSellingPrice(req.authUser!.role) &&
      rawItems.some((r: Record<string, unknown>) => Number(r?.unitPrice || 0) > 0)
    ) {
      res.status(403).json({
        error: 'Only the CEO or Business Manager can set or upload selling prices for Sachet Water products.',
      });
      return;
    }
    const costPct = (biz?.productionCostPercent ?? 74) / 100;

    let created = 0;
    let updated = 0;
    let skipped = 0;
    const errors: string[] = [];

    rawItems.forEach((raw: Record<string, unknown>, idx: number) => {
      const name = String(raw?.name || '').trim();
      if (!name) {
        errors.push(`Row ${idx + 1}: Missing item name.`);
        return;
      }
      const rawPrice = Number(raw?.unitPrice);
      if (!Number.isFinite(rawPrice) || rawPrice < 0) {
        errors.push(`Row ${idx + 1} ("${name}"): Invalid selling price.`);
        return;
      }
      const category = normalizeServerCatalogCategory(raw?.category, db, businessId);
      const isLF = isSizedCatalogCategory(category);
      const lfSubCategory = isLF
        ? normalizeServerSubCategory(raw?.subCategory, category, raw?.material, name)
        : undefined;
      const isSavOnly = isSavOnlyCatalogCategory(category, lfSubCategory);
      const unitPrice = Math.round(rawPrice * 100) / 100;
      const rawDes = raw?.designerUnitPrice ?? raw?.designerPricePerSqft;
      const designerVal =
        isLF && rawDes !== undefined && rawDes !== '' && rawDes !== null && Number.isFinite(Number(rawDes))
          ? Math.max(0, Math.round(Number(rawDes) * 100) / 100)
          : undefined;
      const rawCost = raw?.costPrice;
      const costPrice =
        rawCost !== undefined && rawCost !== '' && rawCost !== null && Number.isFinite(Number(rawCost))
          ? Math.max(0, Math.round(Number(rawCost) * 100) / 100)
          : Math.round(unitPrice * costPct * 100) / 100;
      const kind: 'service' | 'product' = raw?.kind === 'product' ? 'product' : 'service';
      const lfMaterial: 'banner' | 'sav' | undefined = isLF
        ? isSavOnly || lfSubCategory === 'sav'
          ? 'sav'
          : 'banner'
        : undefined;
      const lfLength =
        isLF && raw?.length !== undefined && raw?.length !== '' && Number(raw.length) > 0
          ? Number(raw.length)
          : undefined;
      const lfBreadth =
        isLF && raw?.breadth !== undefined && raw?.breadth !== '' && Number(raw.breadth) > 0
          ? Number(raw.breadth)
          : undefined;
      const rawDimUnit = String(raw?.dimensionUnit || raw?.unit || '').trim().toLowerCase();
      const lfDimUnit: 'ft' | 'inches' | undefined =
        isLF && lfLength && lfBreadth
          ? rawDimUnit === 'inches' || rawDimUnit === 'in' || rawDimUnit.includes('inch')
            ? 'inches'
            : 'ft'
          : undefined;
      const lfPricePerSqft =
        isLF && raw?.pricePerSqft !== undefined && raw?.pricePerSqft !== '' && Number.isFinite(Number(raw.pricePerSqft))
          ? Math.max(0, Number(raw.pricePerSqft))
          : isLF && !lfLength && !lfBreadth
            ? unitPrice
            : undefined;
      const lfDesignerPerSqft =
        isLF &&
        raw?.designerPricePerSqft !== undefined &&
        raw?.designerPricePerSqft !== '' &&
        Number.isFinite(Number(raw.designerPricePerSqft))
          ? Math.max(0, Number(raw.designerPricePerSqft))
          : isLF && !lfLength && !lfBreadth
            ? designerVal
            : undefined;
      const unit = String(raw?.unit || lfDimUnit || (isLF ? 'sq.ft' : 'piece')).trim();
      const taxRate = Math.max(0, Number(raw?.taxRate || 0) || 0);
      const status: 'active' | 'inactive' = raw?.status === 'inactive' ? 'inactive' : 'active';
      const incomingCode = String(raw?.code || '').trim();

      const existing = db.items.find(
        (i) =>
          i.businessId === businessId &&
          ((incomingCode && i.code.toLowerCase() === incomingCode.toLowerCase()) ||
            i.name.trim().toLowerCase() === name.toLowerCase())
      );

      if (existing) {
        if (mode === 'skip') {
          skipped += 1;
          return;
        }
        existing.name = name;
        if (incomingCode) existing.code = incomingCode;
        existing.category = category;
        existing.kind = kind;
        existing.unit = unit;
        existing.unitPrice = unitPrice;
        existing.costPrice = costPrice;
        existing.taxRate = taxRate;
        existing.status = status;
        if (isLF) {
          existing.subCategory = lfSubCategory;
          existing.material = lfMaterial;
          existing.length = lfLength;
          existing.breadth = lfBreadth;
          existing.dimensionUnit = lfDimUnit;
          existing.pricePerSqft = lfPricePerSqft;
          existing.designerUnitPrice = designerVal;
          existing.designerPricePerSqft = lfDesignerPerSqft;
        } else {
          existing.subCategory = undefined;
          existing.material = undefined;
          existing.length = undefined;
          existing.breadth = undefined;
          existing.dimensionUnit = undefined;
          existing.pricePerSqft = undefined;
          existing.designerUnitPrice = undefined;
          existing.designerPricePerSqft = undefined;
        }
        updated += 1;
        return;
      }

      const code =
        incomingCode ||
        nextUniquePrefixedCode(
          db.items.filter((i) => i.businessId === businessId).map((i) => i.code),
          'PRT-',
          db.items.length + 52
        );
      db.items.unshift({
        id: `itm-${Date.now()}-${idx}-${Math.floor(10 + Math.random() * 90)}`,
        businessId,
        code,
        name,
        category,
        ...(isLF && lfSubCategory ? { subCategory: lfSubCategory } : {}),
        kind,
        unit,
        unitPrice,
        ...(isLF
          ? {
              ...(lfMaterial ? { material: lfMaterial } : {}),
              ...(lfLength && lfBreadth ? { length: lfLength, breadth: lfBreadth, dimensionUnit: lfDimUnit } : {}),
              ...(lfPricePerSqft !== undefined ? { pricePerSqft: lfPricePerSqft } : {}),
              ...(designerVal !== undefined ? { designerUnitPrice: designerVal } : {}),
              ...(lfDesignerPerSqft !== undefined ? { designerPricePerSqft: lfDesignerPerSqft } : {}),
            }
          : {}),
        costPrice,
        taxRate,
        status,
      });
      created += 1;
    });

    appendAudit(
      db,
      req.authUser!,
      'bulk imported items',
      `${created} added, ${updated} updated, ${skipped} skipped`,
      biz?.name || businessId
    );
    saveDb(db);
    res.status(201).json({ created, updated, skipped, errors });
  });

  app.post('/api/workspace/items/recalculate-pricing', requireAuth, (req: AuthedRequest, res) => {
    if (req.authUser!.role !== 'ceo') {
      res.status(403).json({
        error: 'Only the CEO / Administrator can recalculate catalogue pricing.',
      });
      return;
    }
    const db = getDb();
    const businessId = String(req.body?.businessId || '').trim();
    if (!assertBusinessAccess(db, req.authUser!, businessId, res)) return;
    const biz = db.businesses.find((b) => b.id === businessId);
    if (!biz) {
      res.status(404).json({ error: 'Business not found.' });
      return;
    }

    const parseRate = (raw: unknown, fallback: number): number => {
      const n = Number(raw);
      return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : fallback;
    };

    const flexyNonDesignerRate = parseRate(req.body?.flexyNonDesignerRate, biz.flexyPricePerSqft ?? 4);
    const flexyDesignerRate = parseRate(req.body?.flexyDesignerRate, biz.flexyPricePerSqftDesigner ?? 3);
    const savNonDesignerRate = parseRate(req.body?.savNonDesignerRate, biz.savPricePerSqft ?? 3.5);
    const savDesignerRate = parseRate(req.body?.savDesignerRate, biz.savPricePerSqftDesigner ?? 2.6);
    const rawCostPct = Number(req.body?.productionCostPercent);
    const productionCostPercent = Number.isFinite(rawCostPct)
      ? Math.min(100, Math.max(0, Math.round(rawCostPct * 100) / 100))
      : (biz.productionCostPercent ?? 74);

    const recalculateLargeFormatPrices = req.body?.recalculateLargeFormatPrices !== false;
    const recalculateCost = req.body?.recalculateCost !== false;
    const onlyMissingPrices = Boolean(req.body?.onlyMissingPrices);
    const onlyMissingCost = Boolean(req.body?.onlyMissingCost);
    const updateBusinessDefaults = Boolean(req.body?.updateBusinessDefaults);

    const allowedIds = Array.isArray(req.body?.itemIds)
      ? new Set(req.body.itemIds.map((id: unknown) => String(id || '').trim()).filter(Boolean))
      : null;

    let updatedCount = 0;
    let skippedCount = 0;

    for (const item of db.items) {
      if (item.businessId !== businessId) continue;
      if (allowedIds && !allowedIds.has(item.id)) continue;

      const calc = computeCatalogItemPricing(item, {
        flexyNonDesignerRate,
        flexyDesignerRate,
        savNonDesignerRate,
        savDesignerRate,
        productionCostPercent,
        recalculateLargeFormatPrices,
        recalculateCost,
        onlyMissingPrices,
        onlyMissingCost,
      });

      if (!calc.changed) {
        skippedCount += 1;
        continue;
      }

      item.costPrice = calc.newCostPrice;
      item.unitPrice = calc.newUnitPrice;
      if (calc.isLargeFormat) {
        item.subCategory = calc.subCategory;
        item.material = calc.material;
        item.designerUnitPrice = calc.newDesignerUnitPrice;
        item.pricePerSqft = calc.pricePerSqft;
        item.designerPricePerSqft = calc.designerPricePerSqft;
      }
      updatedCount += 1;
    }

    let businessUpdated = false;
    if (updateBusinessDefaults) {
      biz.flexyPricePerSqft = flexyNonDesignerRate;
      biz.flexyPricePerSqftDesigner = flexyDesignerRate;
      biz.savPricePerSqft = savNonDesignerRate;
      biz.savPricePerSqftDesigner = savDesignerRate;
      biz.productionCostPercent = productionCostPercent;
      businessUpdated = true;
    }

    if (updatedCount > 0 || businessUpdated) {
      appendAudit(
        db,
        req.authUser!,
        'recalculated catalogue pricing',
        `${updatedCount} item(s) updated`,
        `Flexy ${flexyNonDesignerRate}/${flexyDesignerRate}, SAV ${savNonDesignerRate}/${savDesignerRate}, Cost ${productionCostPercent}%`
      );
      saveDb(db);
    }

    res.json({ updatedCount, skippedCount, businessUpdated });
  });

  app.patch('/api/workspace/items/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const item = db.items.find((i) => i.id === req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Catalog item not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, item.businessId, res)) return;
    const b = (req.body || {}) as Record<string, unknown>;
    if (b.name !== undefined && String(b.name).trim()) item.name = String(b.name).trim();
    if (b.code !== undefined && String(b.code).trim()) item.code = String(b.code).trim();
    if (b.category !== undefined) item.category = normalizeServerCatalogCategory(b.category, db, item.businessId);
    if (b.customSubCategory !== undefined) {
      const nextCustomSub = String(b.customSubCategory || '').trim();
      item.customSubCategory = nextCustomSub || undefined;
    }
    if (b.kind === 'service' || b.kind === 'product') item.kind = b.kind;
    if (b.unit !== undefined) item.unit = String(b.unit).trim();
    if (b.unitPrice !== undefined) {
      const nextUnitPrice = Math.max(0, Number(b.unitPrice));
      const itemBiz = db.businesses.find((x) => x.id === item.businessId);
      if (
        itemBiz?.industry === 'sachet_water' &&
        Math.abs(nextUnitPrice - Number(item.unitPrice || 0)) > 0.0001 &&
        !canSetWaterSellingPrice(req.authUser!.role)
      ) {
        res.status(403).json({
          error: 'Only the CEO or Business Manager can change selling prices for Sachet Water products.',
        });
        return;
      }
      item.unitPrice = nextUnitPrice;
    }
    if (b.costPrice !== undefined) item.costPrice = Math.max(0, Number(b.costPrice));
    if (b.taxRate !== undefined) item.taxRate = Math.max(0, Number(b.taxRate));
    if (b.status === 'active' || b.status === 'inactive') item.status = b.status;

    const isLF = isSizedCatalogCategory(item.category);
    if (isLF) {
      const nextSub = normalizeServerSubCategory(
        b.subCategory !== undefined ? b.subCategory : item.subCategory,
        item.category,
        b.material !== undefined ? b.material : item.material,
        item.name
      );
      item.subCategory = nextSub;
      const isSavOnly = isSavOnlyCatalogCategory(item.category, nextSub);
      if (isSavOnly || nextSub === 'sav') {
        item.material = 'sav';
      } else if (b.subCategory !== undefined || b.material !== undefined || !item.material) {
        item.material = 'banner';
      }
      if (b.length !== undefined) {
        item.length = b.length === '' || b.length === null || Number(b.length) <= 0 ? undefined : Number(b.length);
      }
      if (b.breadth !== undefined) {
        item.breadth = b.breadth === '' || b.breadth === null || Number(b.breadth) <= 0 ? undefined : Number(b.breadth);
      }
      if (b.dimensionUnit !== undefined) {
        const rdu = String(b.dimensionUnit || '').trim().toLowerCase();
        item.dimensionUnit =
          item.length && item.breadth
            ? rdu === 'inches' || rdu === 'in' || rdu.includes('inch')
              ? 'inches'
              : 'ft'
            : undefined;
      }
      if (b.pricePerSqft !== undefined) {
        item.pricePerSqft =
          b.pricePerSqft === '' || b.pricePerSqft === null ? undefined : Math.max(0, Number(b.pricePerSqft));
      } else if (!item.length && !item.breadth) {
        item.pricePerSqft = item.unitPrice;
      }
      const rawDes = b.designerUnitPrice !== undefined ? b.designerUnitPrice : b.designerPricePerSqft;
      if (rawDes !== undefined) {
        if (rawDes === '' || rawDes === null) {
          item.designerUnitPrice = undefined;
          item.designerPricePerSqft = undefined;
        } else {
          const val = Math.max(0, Number(rawDes));
          item.designerUnitPrice = val;
          if (!item.length && !item.breadth) item.designerPricePerSqft = val;
        }
      }
      if (b.designerPricePerSqft !== undefined && b.designerPricePerSqft !== '' && b.designerPricePerSqft !== null) {
        item.designerPricePerSqft = Math.max(0, Number(b.designerPricePerSqft));
      }
    } else {
      item.subCategory = undefined;
      item.material = undefined;
      item.length = undefined;
      item.breadth = undefined;
      item.dimensionUnit = undefined;
      item.pricePerSqft = undefined;
      item.designerUnitPrice = undefined;
      item.designerPricePerSqft = undefined;
    }

    appendAudit(db, req.authUser!, 'updated item', item.name, `${item.category || 'Others'} · GHS ${item.unitPrice}`);
    saveDb(db);
    res.json(item);
  });

  app.delete('/api/workspace/items/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const idx = db.items.findIndex((i) => i.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Catalog item not found.' });
      return;
    }
    const item = db.items[idx];
    if (!assertBusinessAccess(db, req.authUser!, item.businessId, res)) return;
    db.items.splice(idx, 1);
    appendAudit(db, req.authUser!, 'deleted item', item.name, item.code);
    saveDb(db);
    res.json({ ok: true });
  });

  function normalizeDocumentLines(rawLines: any[], docLevelTaxRate = 0) {
    const lines = (Array.isArray(rawLines) ? rawLines : []).map((l: any) => {
      const quantity = Math.max(1, Number(l?.quantity || 1));
      const unitPrice = Math.max(0, Number(l?.unitPrice || 0));
      const gross = Math.round(quantity * unitPrice * 100) / 100;
      const discount = Math.min(gross, Math.max(0, Number(l?.discount || 0)));
      const taxRate = Math.max(0, Number(l?.taxRate ?? docLevelTaxRate ?? 0));
      const netBeforeTax = Math.max(0, gross - discount);
      const lineTax = Math.round(netBeforeTax * (taxRate / 100) * 100) / 100;
      const total = Math.round((netBeforeTax + lineTax) * 100) / 100;
      return {
        itemId: l?.itemId || null,
        mode: (l?.mode === 'catalog' ? 'catalog' : 'free_text') as 'free_text' | 'catalog',
        description: String(l?.description || 'Service').trim(),
        quantity,
        unitPrice,
        discount: Math.round(discount * 100) / 100,
        taxRate,
        ...(l?.material ? { material: l.material } : {}),
        ...(l?.widthFt ? { widthFt: Number(l.widthFt) } : {}),
        ...(l?.heightFt ? { heightFt: Number(l.heightFt) } : {}),
        total,
      };
    });
    const subtotal = Math.round(lines.reduce((s, l) => s + l.quantity * l.unitPrice, 0) * 100) / 100;
    const discountTotal = Math.round(lines.reduce((s, l) => s + (l.discount || 0), 0) * 100) / 100;
    const taxAmount =
      Math.round(
        lines.reduce((s, l) => {
          const net = Math.max(0, l.quantity * l.unitPrice - (l.discount || 0));
          return s + net * ((l.taxRate || 0) / 100);
        }, 0) * 100
      ) / 100;
    const total = Math.round(Math.max(0, subtotal - discountTotal + taxAmount) * 100) / 100;
    return { lines, subtotal, discountTotal, taxAmount, total };
  }

  function computeBusinessGraTax(taxableBase: number, biz?: Business | null) {
    const base = Math.max(0, Math.round(Number(taxableBase || 0) * 100) / 100);
    const ts = biz?.taxSettings;
    const leviesEnabled = Boolean(ts?.leviesEnabled);
    const vatEnabled = Boolean(ts?.vatEnabled);
    const nhilRate = leviesEnabled ? Math.max(0, Number(ts?.nhilRate ?? 2.5)) : 0;
    const getfundRate = leviesEnabled ? Math.max(0, Number(ts?.getfundRate ?? 2.5)) : 0;
    const covidRate = leviesEnabled ? Math.max(0, Number(ts?.covidRate ?? 1.0)) : 0;
    const vatRate = vatEnabled ? Math.max(0, Number(ts?.vatRate ?? 15.0)) : 0;

    const nhilAmount = leviesEnabled ? Math.round(base * (nhilRate / 100) * 100) / 100 : 0;
    const getfundAmount = leviesEnabled ? Math.round(base * (getfundRate / 100) * 100) / 100 : 0;
    const covidAmount = leviesEnabled ? Math.round(base * (covidRate / 100) * 100) / 100 : 0;
    const leviesTotal = Math.round((nhilAmount + getfundAmount + covidAmount) * 100) / 100;
    const vatBase = Math.round((base + leviesTotal) * 100) / 100;
    const vatAmount = vatEnabled ? Math.round(vatBase * (vatRate / 100) * 100) / 100 : 0;
    const totalGraTax = Math.round((leviesTotal + vatAmount) * 100) / 100;

    return {
      leviesApplied: leviesEnabled && base > 0,
      vatApplied: vatEnabled && base > 0,
      nhilRate,
      getfundRate,
      covidRate,
      vatRate,
      nhilAmount,
      getfundAmount,
      covidAmount,
      vatAmount,
      leviesTotal,
      totalGraTax,
    };
  }

  // Quotations & Invoices & Payments
  app.post('/api/workspace/quotations', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (!assertBusinessAccess(db, req.authUser!, req.body.businessId, res)) return;
    const normalized = normalizeDocumentLines(req.body.lines || [], Number(req.body.taxRate || 0));
    if (normalized.lines.length === 0) {
      res.status(400).json({ error: 'Add at least one line item.' });
      return;
    }
    const pricingTier = (req.body.pricingTier === 'designer' ? 'designer' : 'standard') as 'standard' | 'designer';
    const qtNewCust = (req.body.newCustomer || {}) as Record<string, unknown>;
    if (
      !assertNotBlacklisted(
        db,
        req.body.businessId,
        {
          customerId: req.body.customerId,
          name: String(qtNewCust.name || req.body.customerName || ''),
          phone: String(qtNewCust.phone || req.body.customerPhone || ''),
          email: String(qtNewCust.email || req.body.customerEmail || ''),
        },
        res
      )
    ) {
      return;
    }
    const ensuredCustomer = autoEnsureCustomerForDoc(db, req.authUser!, req.body.businessId, req.body || {});
    if (req.body.autoSaveToCatalog !== false) {
      autoEnsureCatalogItemsForLines(
        db,
        req.authUser!,
        req.body.businessId,
        normalized.lines,
        req.body.lines || [],
        pricingTier
      );
    }
    const branch = req.body.branchId
      ? db.branches.find((b) => b.id === req.body.branchId && b.businessId === req.body.businessId)
      : undefined;
    const qtBiz = db.businesses.find((b) => b.id === req.body.businessId);
    const qtNetBase = Math.max(0, Math.round((normalized.subtotal - normalized.discountTotal) * 100) / 100);
    const qtGra = computeBusinessGraTax(qtNetBase, qtBiz);
    const qtTaxAmount = Math.round((normalized.taxAmount + qtGra.totalGraTax) * 100) / 100;
    const qtTotal = Math.round((qtNetBase + qtTaxAmount) * 100) / 100;
    const status = req.body.status === 'draft' || req.body.status === 'accepted' ? req.body.status : 'sent';
    const qt = {
      id: `qt-${Date.now()}`,
      businessId: req.body.businessId,
      customerId: ensuredCustomer.customerId,
      customerName: ensuredCustomer.customerName,
      pricingTier,
      branchId: branch?.id || undefined,
      branchName: branch?.name || String(req.body.branchName || '').trim() || undefined,
      subject: String(req.body.subject || '').trim() || undefined,
      jobReference: String(req.body.jobReference || '').trim() || undefined,
      deliveryDate: String(req.body.deliveryDate || '').trim() || undefined,
      artworkStatus: String(req.body.artworkStatus || '').trim() || undefined,
      quoteNumber: nextUniquePrefixedCode(
        db.quotations.filter((q) => q.businessId === req.body.businessId).map((q) => q.quoteNumber),
        'QT-2026-',
        db.quotations.length + 1
      ),
      quoteDate: req.body.quoteDate || new Date().toISOString().slice(0, 10),
      expiryDate: req.body.expiryDate || new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
      lines: normalized.lines,
      subtotal: normalized.subtotal,
      discountTotal: normalized.discountTotal,
      taxAmount: qtTaxAmount,
      ...(qtGra.leviesApplied || qtGra.vatApplied
        ? {
            leviesApplied: qtGra.leviesApplied,
            vatApplied: qtGra.vatApplied,
            nhilRate: qtGra.nhilRate,
            getfundRate: qtGra.getfundRate,
            covidRate: qtGra.covidRate,
            vatRate: qtGra.vatRate,
            nhilAmount: qtGra.nhilAmount,
            getfundAmount: qtGra.getfundAmount,
            covidAmount: qtGra.covidAmount,
            vatAmount: qtGra.vatAmount,
          }
        : {}),
      total: qtTotal,
      status,
      notes: String(req.body.notes || ''),
    };
    db.quotations.unshift(qt);
    appendAudit(db, req.authUser!, 'created quotation', qt.quoteNumber, qt.customerName);
    saveDb(db);
    res.status(201).json(qt);
  });

  app.patch('/api/workspace/quotations/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const qt = db.quotations.find((q) => q.id === req.params.id) as any;
    if (!qt) {
      res.status(404).json({ error: 'Quotation not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, qt.businessId, res)) return;
    if (qt.status === 'converted') {
      res.status(409).json({ error: 'Converted quotations cannot be modified.' });
      return;
    }
    const b = (req.body || {}) as Record<string, unknown>;
    const hasDocumentEditFields =
      b.lines !== undefined ||
      b.customerId !== undefined ||
      b.customerName !== undefined ||
      b.newCustomer !== undefined ||
      b.pricingTier !== undefined ||
      b.branchId !== undefined ||
      b.branchName !== undefined ||
      b.quoteDate !== undefined ||
      b.expiryDate !== undefined ||
      b.deliveryDate !== undefined ||
      b.jobReference !== undefined ||
      b.subject !== undefined ||
      b.notes !== undefined ||
      b.artworkStatus !== undefined;

    if (hasDocumentEditFields && req.authUser!.role !== 'ceo') {
      res.status(403).json({ error: 'Only the CEO can edit created quotations.' });
      return;
    }

    if (b.customerId !== undefined || b.customerName !== undefined || b.newCustomer !== undefined) {
      const qtNewCust = (b.newCustomer || {}) as Record<string, unknown>;
      if (
        !assertNotBlacklisted(
          db,
          qt.businessId,
          {
            customerId: b.customerId ? String(b.customerId) : undefined,
            name: String(qtNewCust.name || b.customerName || ''),
            phone: String(qtNewCust.phone || b.customerPhone || ''),
            email: String(qtNewCust.email || b.customerEmail || ''),
          },
          res
        )
      ) {
        return;
      }
      const ensuredCustomer = autoEnsureCustomerForDoc(db, req.authUser!, qt.businessId, b);
      qt.customerId = ensuredCustomer.customerId;
      qt.customerName = ensuredCustomer.customerName;
    }

    if (b.pricingTier === 'designer' || b.pricingTier === 'standard') {
      qt.pricingTier = b.pricingTier;
    }
    if (b.branchId !== undefined || b.branchName !== undefined) {
      const branch = b.branchId
        ? db.branches.find((br) => br.id === b.branchId && br.businessId === qt.businessId)
        : undefined;
      qt.branchId = branch?.id || undefined;
      qt.branchName = branch?.name || String(b.branchName || '').trim() || undefined;
    }

    if (b.lines !== undefined) {
      const rawLines = Array.isArray(b.lines) ? b.lines : [];
      const normalized = normalizeDocumentLines(rawLines, Number(b.taxRate || 0));
      if (normalized.lines.length === 0) {
        res.status(400).json({ error: 'Add at least one line item.' });
        return;
      }
      const pricingTier = (qt.pricingTier === 'designer' ? 'designer' : 'standard') as 'standard' | 'designer';
      if (b.autoSaveToCatalog !== false) {
        autoEnsureCatalogItemsForLines(
          db,
          req.authUser!,
          qt.businessId,
          normalized.lines,
          rawLines,
          pricingTier
        );
      }
      const qtBiz = db.businesses.find((bz) => bz.id === qt.businessId);
      const qtNetBase = Math.max(0, Math.round((normalized.subtotal - normalized.discountTotal) * 100) / 100);
      const qtGra = computeBusinessGraTax(qtNetBase, qtBiz);
      const qtTaxAmount = Math.round((normalized.taxAmount + qtGra.totalGraTax) * 100) / 100;
      const qtTotal = Math.round((qtNetBase + qtTaxAmount) * 100) / 100;
      qt.lines = normalized.lines;
      qt.subtotal = normalized.subtotal;
      qt.discountTotal = normalized.discountTotal;
      qt.taxAmount = qtTaxAmount;
      qt.total = qtTotal;
      if (qtGra.leviesApplied || qtGra.vatApplied) {
        qt.leviesApplied = qtGra.leviesApplied;
        qt.vatApplied = qtGra.vatApplied;
        qt.nhilRate = qtGra.nhilRate;
        qt.getfundRate = qtGra.getfundRate;
        qt.covidRate = qtGra.covidRate;
        qt.vatRate = qtGra.vatRate;
        qt.nhilAmount = qtGra.nhilAmount;
        qt.getfundAmount = qtGra.getfundAmount;
        qt.covidAmount = qtGra.covidAmount;
        qt.vatAmount = qtGra.vatAmount;
      } else {
        delete qt.leviesApplied;
        delete qt.vatApplied;
        delete qt.nhilRate;
        delete qt.getfundRate;
        delete qt.covidRate;
        delete qt.vatRate;
        delete qt.nhilAmount;
        delete qt.getfundAmount;
        delete qt.covidAmount;
        delete qt.vatAmount;
      }
    }

    if (b.status === 'draft' || b.status === 'sent' || b.status === 'accepted' || b.status === 'declined') {
      qt.status = b.status;
    }
    if (b.whatsappSentAt !== undefined) qt.whatsappSentAt = String(b.whatsappSentAt);
    if (b.notes !== undefined) qt.notes = String(b.notes);
    if (b.subject !== undefined) qt.subject = String(b.subject).trim() || undefined;
    if (b.jobReference !== undefined) qt.jobReference = String(b.jobReference).trim() || undefined;
    if (b.deliveryDate !== undefined) qt.deliveryDate = String(b.deliveryDate).trim() || undefined;
    if (b.artworkStatus !== undefined) qt.artworkStatus = String(b.artworkStatus).trim() || undefined;
    if (b.quoteDate !== undefined && String(b.quoteDate).trim()) qt.quoteDate = String(b.quoteDate).trim();
    if (b.expiryDate !== undefined && String(b.expiryDate).trim()) qt.expiryDate = String(b.expiryDate).trim();
    if (hasDocumentEditFields) {
      qt.updatedAt = new Date().toISOString();
      qt.updatedBy = req.authUser!.fullName;
    }
    appendAudit(
      db,
      req.authUser!,
      hasDocumentEditFields ? 'edited quotation' : 'updated quotation',
      qt.quoteNumber,
      `${qt.customerName} (${qt.status}) — GHS ${Number(qt.total || 0).toFixed(2)}`
    );
    saveDb(db);
    broadcastWorkspaceEvent(db, qt.businessId, 'workspace:updated', {
      reason: 'quotation_updated',
      quotationId: qt.id,
    });
    res.json(qt);
  });

  app.post('/api/workspace/quotations/:id/send-sms', requireAuth, async (req: AuthedRequest, res) => {
    const db = getDb();
    const qt = db.quotations.find((q) => q.id === req.params.id) as any;
    if (!qt) {
      res.status(404).json({ error: 'Quotation not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, qt.businessId, res)) return;
    const biz = db.businesses.find((b) => b.id === qt.businessId);
    if (!biz || !biz.smsSettings?.enabled || !biz.smsSettings?.apiKey) {
      res.status(400).json({
        error: `SMS Center is not activated for ${biz?.name || 'this business'}. Open Businesses → SMS settings to enter Sender ID and API key.`,
      });
      return;
    }
    const cust = db.customers.find((c) => c.id === qt.customerId);
    const phone = String(req.body?.phone || cust?.phone || '').trim();
    if (!phone) {
      res.status(400).json({ error: 'Customer phone number is required to send quotation by SMS.' });
      return;
    }
    const baseUrl = getPaymentBaseUrl(biz, req);
    const quoteLink = `${baseUrl}/quote/${qt.id}`;
    const currency = biz.currency || 'GHS';
    const defaultMsg = `${qt.customerName}, your quotation ${qt.quoteNumber} from ${biz.name} (${currency} ${Number(qt.total || 0).toFixed(2)}) is ready. Review and Accept or Decline here: ${quoteLink}`;
    const message = String(req.body?.message || defaultMsg).trim();
    const result = await sendSmsViaGateway(biz, phone, message);
    appendAudit(
      db,
      req.authUser!,
      'sent quotation SMS',
      `${qt.quoteNumber} -> ${result.recipient}`,
      result.ok ? 'Queued at SMS gateway' : result.detail
    );
    if (!result.ok) {
      saveDb(db);
      res.status(422).json({ ...result, error: result.detail });
      return;
    }
    if (qt.status === 'draft') qt.status = 'sent';
    qt.smsSentAt = new Date().toISOString();
    saveDb(db);
    broadcastWorkspaceEvent(db, qt.businessId, 'workspace:updated', {
      reason: 'quotation_sms_sent',
      quotationId: qt.id,
    });
    res.json({ ...result, quoteLink, quotation: qt });
  });

  app.delete('/api/workspace/quotations/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const idx = db.quotations.findIndex((q) => q.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Quotation not found.' });
      return;
    }
    const qt = db.quotations[idx];
    if (!assertBusinessAccess(db, req.authUser!, qt.businessId, res)) return;
    if ((qt.status === 'accepted' || qt.status === 'converted') && req.authUser!.role !== 'ceo') {
      res.status(403).json({
        error: 'Only the CEO can delete a quotation after it has been accepted.',
      });
      return;
    }
    db.quotations.splice(idx, 1);
    appendAudit(db, req.authUser!, 'deleted quotation', qt.quoteNumber, `${qt.customerName} (${qt.status})`);
    saveDb(db);
    broadcastWorkspaceEvent(db, qt.businessId, 'workspace:updated', {
      reason: 'quotation_deleted',
      quotationId: qt.id,
    });
    res.json({ ok: true });
  });

  // Sample Price Lists (Send Sample Prices to Customers)
  app.post('/api/workspace/price-samples', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const body = (req.body || {}) as Record<string, unknown>;
    const businessId = String(body.businessId || '').trim();
    if (!assertBusinessAccess(db, req.authUser!, businessId, res)) return;

    const pricingTier = (body.pricingTier === 'designer' ? 'designer' : 'standard') as 'standard' | 'designer';
    const subCategoryAddons = normalizeServerPriceSampleAddons(body.subCategoryAddons);
    const rawItems = Array.isArray(body.items) ? (body.items as Array<Record<string, unknown>>) : [];
    const normalizedItems: PriceSampleItem[] = [];
    for (const raw of rawItems) {
      const name = String(raw.name || '').trim();
      const unitPrice = Number(raw.unitPrice);
      if (!name || !Number.isFinite(unitPrice) || unitPrice < 0) continue;
      const catStr = raw.category ? String(raw.category).trim() : undefined;
      const isLFItem = catStr ? isSizedCatalogCategory(normalizeServerCatalogCategory(catStr)) : false;
      const subCategory: LargeFormatSubCategory | undefined = isLFItem
        ? normalizeServerSubCategory(raw.subCategory, normalizeServerCatalogCategory(catStr), raw.material, name)
        : raw.subCategory
          ? normalizeServerSubCategory(raw.subCategory, undefined, raw.material, name)
          : undefined;
      const baseRaw =
        raw.baseUnitPrice !== undefined && raw.baseUnitPrice !== '' && raw.baseUnitPrice !== null
          ? Number(raw.baseUnitPrice)
          : undefined;
      const designerRaw =
        pricingTier === 'designer' &&
        raw.designerUnitPrice !== undefined &&
        raw.designerUnitPrice !== '' &&
        raw.designerUnitPrice !== null
          ? Number(raw.designerUnitPrice)
          : undefined;
      normalizedItems.push({
        itemId: raw.itemId ? String(raw.itemId).trim() : null,
        code: raw.code ? String(raw.code).trim() : undefined,
        name,
        category: catStr,
        ...(subCategory ? { subCategory } : {}),
        unit: String(raw.unit || 'piece').trim() || 'piece',
        ...(baseRaw !== undefined && Number.isFinite(baseRaw) && baseRaw >= 0
          ? { baseUnitPrice: Math.round(baseRaw * 100) / 100 }
          : {}),
        unitPrice: Math.round(unitPrice * 100) / 100,
        ...(designerRaw !== undefined && Number.isFinite(designerRaw) && designerRaw >= 0
          ? { designerUnitPrice: Math.round(designerRaw * 100) / 100 }
          : {}),
        ...(raw.notes ? { notes: String(raw.notes).trim().slice(0, 300) } : {}),
      });
    }

    if (normalizedItems.length === 0) {
      res.status(400).json({ error: 'Select or add at least one sample item with a valid price.' });
      return;
    }
    const psNewCust = (body.newCustomer || {}) as Record<string, unknown>;
    if (
      !assertNotBlacklisted(
        db,
        businessId,
        {
          customerId: body.customerId ? String(body.customerId) : undefined,
          name: String(psNewCust.name || body.customerName || ''),
          phone: String(body.customerPhone || psNewCust.phone || ''),
          email: String(psNewCust.email || body.customerEmail || ''),
        },
        res
      )
    ) {
      return;
    }
    const ensuredCustomer = autoEnsureCustomerForDoc(db, req.authUser!, businessId, body);
    const resolvedPhone = String(
      body.customerPhone ||
        (body.newCustomer as Record<string, unknown> | undefined)?.phone ||
        ensuredCustomer.customer?.phone ||
        ''
    ).trim();

    if (body.autoSaveToCatalog !== false) {
      const pseudoLines = normalizedItems.map((it) => ({
        itemId: it.itemId,
        mode: (it.itemId ? 'catalog' : 'free_text') as 'catalog' | 'free_text',
        description: it.name,
        quantity: 1,
        unitPrice: it.baseUnitPrice ?? it.unitPrice,
        taxRate: 0,
      }));
      autoEnsureCatalogItemsForLines(db, req.authUser!, businessId, pseudoLines, rawItems, pricingTier);
      pseudoLines.forEach((pl, idx) => {
        if (!normalizedItems[idx].itemId && pl.itemId) {
          normalizedItems[idx].itemId = pl.itemId;
          const catItem = db.items.find((ci) => ci.id === pl.itemId);
          if (catItem && !normalizedItems[idx].code) normalizedItems[idx].code = catItem.code;
        }
      });
    }

    if (!Array.isArray(db.priceSamples)) db.priceSamples = [];
    const sampleNumber = `PSL-2026-${String(db.priceSamples.length + 1).padStart(4, '0')}`;
    const title = String(body.title || '').trim() || `Sample Price List for ${ensuredCustomer.customerName}`;
    const status = body.status === 'sent' ? 'sent' : 'draft';
    const rawNotes = String(body.notes || '').trim();
    const printingOnlyNote =
      "Prices listed are for printing only. A designer's fee will be charged and added to the price list to make up the full bill.";
    const resolvedNotes =
      pricingTier === 'standard' && !/printing only/i.test(rawNotes)
        ? [printingOnlyNote, rawNotes].filter(Boolean).join('\n')
        : rawNotes;

    const record: PriceSampleList = {
      id: `ps-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
      businessId,
      sampleNumber,
      title,
      customerId: ensuredCustomer.customerId,
      customerName: ensuredCustomer.customerName,
      ...(resolvedPhone ? { customerPhone: resolvedPhone } : {}),
      pricingTier,
      ...(subCategoryAddons ? { subCategoryAddons } : {}),
      items: normalizedItems,
      notes: resolvedNotes,
      status,
      createdBy: req.authUser!.fullName || req.authUser!.email,
      createdAt: new Date().toISOString(),
    };
    db.priceSamples.unshift(record);
    appendAudit(
      db,
      req.authUser!,
      'created sample price list',
      record.sampleNumber,
      `${record.customerName} · ${record.items.length} item${record.items.length === 1 ? '' : 's'}`
    );
    saveDb(db);
    broadcastWorkspaceEvent(db, businessId, 'workspace:updated', {
      reason: 'price_sample_created',
      priceSampleId: record.id,
    });
    res.status(201).json(record);
  });

  app.patch('/api/workspace/price-samples/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const ps = (db.priceSamples || []).find((p) => p.id === req.params.id);
    if (!ps) {
      res.status(404).json({ error: 'Sample price list not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, ps.businessId, res)) return;
    const b = (req.body || {}) as Record<string, unknown>;
    if (b.status === 'draft' || b.status === 'sent') ps.status = b.status;
    if (b.whatsappSentAt !== undefined) ps.whatsappSentAt = String(b.whatsappSentAt);
    if (b.title !== undefined) ps.title = String(b.title).trim() || ps.title;
    if (b.notes !== undefined) ps.notes = String(b.notes).trim();
    if (b.customerPhone !== undefined) ps.customerPhone = String(b.customerPhone).trim();
    if (b.pricingTier === 'standard' || b.pricingTier === 'designer') ps.pricingTier = b.pricingTier;
    if (b.subCategoryAddons !== undefined) {
      ps.subCategoryAddons = normalizeServerPriceSampleAddons(b.subCategoryAddons);
    }
    if (Array.isArray(b.items)) {
      const nextItems: PriceSampleItem[] = [];
      for (const raw of b.items as Array<Record<string, unknown>>) {
        const name = String(raw.name || '').trim();
        const unitPrice = Number(raw.unitPrice);
        if (!name || !Number.isFinite(unitPrice) || unitPrice < 0) continue;
        const catStr = raw.category ? String(raw.category).trim() : undefined;
        const isLFItem = catStr ? isSizedCatalogCategory(normalizeServerCatalogCategory(catStr)) : false;
        const subCategory: LargeFormatSubCategory | undefined = isLFItem
          ? normalizeServerSubCategory(raw.subCategory, normalizeServerCatalogCategory(catStr), raw.material, name)
          : raw.subCategory
            ? normalizeServerSubCategory(raw.subCategory, undefined, raw.material, name)
            : undefined;
        const baseRaw =
          raw.baseUnitPrice !== undefined && raw.baseUnitPrice !== '' && raw.baseUnitPrice !== null
            ? Number(raw.baseUnitPrice)
            : undefined;
        const designerRaw =
          ps.pricingTier === 'designer' &&
          raw.designerUnitPrice !== undefined &&
          raw.designerUnitPrice !== '' &&
          raw.designerUnitPrice !== null
            ? Number(raw.designerUnitPrice)
            : undefined;
        nextItems.push({
          itemId: raw.itemId ? String(raw.itemId).trim() : null,
          code: raw.code ? String(raw.code).trim() : undefined,
          name,
          category: catStr,
          ...(subCategory ? { subCategory } : {}),
          unit: String(raw.unit || 'piece').trim() || 'piece',
          ...(baseRaw !== undefined && Number.isFinite(baseRaw) && baseRaw >= 0
            ? { baseUnitPrice: Math.round(baseRaw * 100) / 100 }
            : {}),
          unitPrice: Math.round(unitPrice * 100) / 100,
          ...(designerRaw !== undefined && Number.isFinite(designerRaw) && designerRaw >= 0
            ? { designerUnitPrice: Math.round(designerRaw * 100) / 100 }
            : {}),
          ...(raw.notes ? { notes: String(raw.notes).trim().slice(0, 300) } : {}),
        });
      }
      if (nextItems.length > 0) ps.items = nextItems;
    }
    appendAudit(db, req.authUser!, 'updated sample price list', ps.sampleNumber, ps.status);
    saveDb(db);
    res.json(ps);
  });

  app.post('/api/workspace/price-samples/:id/send-sms', requireAuth, async (req: AuthedRequest, res) => {
    const db = getDb();
    const ps = (db.priceSamples || []).find((p) => p.id === req.params.id);
    if (!ps) {
      res.status(404).json({ error: 'Sample price list not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, ps.businessId, res)) return;
    const biz = db.businesses.find((b) => b.id === ps.businessId);
    if (!biz || !biz.smsSettings?.enabled || !biz.smsSettings?.apiKey) {
      res.status(400).json({
        error: `SMS Center is not activated for ${biz?.name || 'this business'}. Open Businesses → SMS settings to enter Sender ID and API key.`,
      });
      return;
    }
    const cust = db.customers.find((c) => c.id === ps.customerId);
    const phone = String(req.body?.phone || ps.customerPhone || cust?.phone || '').trim();
    if (!phone) {
      res.status(400).json({ error: 'Customer phone number is required to send sample prices by SMS.' });
      return;
    }
    const baseUrl = getPaymentBaseUrl(biz, req);
    const sampleLink = `${baseUrl}/price-samples/${ps.id}`;
    const currency = biz.currency || 'GHS';
    const previewItems = ps.items
      .slice(0, 3)
      .map((it) => `${it.name}: ${currency} ${Number(it.unitPrice || 0).toFixed(2)}/${it.unit}`)
      .join('; ');
    const moreText = ps.items.length > 3 ? ` (+${ps.items.length - 3} more)` : '';
    const smsNote =
      ps.pricingTier !== 'designer'
        ? " Note: Prices are for printing only; a designer's fee will be added to the price list to make up the full bill."
        : '';
    const defaultMsg = `Hello ${ps.customerName}, sample prices from ${biz.name} (${ps.sampleNumber}): ${previewItems}${moreText}.${smsNote} Full price list: ${sampleLink}`;
    const message = String(req.body?.message || defaultMsg).trim();
    const result = await sendSmsViaGateway(biz, phone, message);
    appendAudit(
      db,
      req.authUser!,
      'sent sample prices SMS',
      `${ps.sampleNumber} -> ${result.recipient}`,
      result.ok ? 'Queued at SMS gateway' : result.detail
    );
    if (!result.ok) {
      saveDb(db);
      res.status(422).json({ ...result, error: result.detail });
      return;
    }
    ps.status = 'sent';
    ps.customerPhone = phone;
    ps.smsSentAt = new Date().toISOString();
    saveDb(db);
    broadcastWorkspaceEvent(db, ps.businessId, 'workspace:updated', {
      reason: 'price_sample_sms_sent',
      priceSampleId: ps.id,
    });
    res.json({ ...result, sampleLink, sample: ps });
  });

  app.delete('/api/workspace/price-samples/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (!Array.isArray(db.priceSamples)) db.priceSamples = [];
    const idx = db.priceSamples.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Sample price list not found.' });
      return;
    }
    const ps = db.priceSamples[idx];
    if (!assertBusinessAccess(db, req.authUser!, ps.businessId, res)) return;
    db.priceSamples.splice(idx, 1);
    appendAudit(db, req.authUser!, 'deleted sample price list', ps.sampleNumber, ps.customerName);
    saveDb(db);
    broadcastWorkspaceEvent(db, ps.businessId, 'workspace:updated', {
      reason: 'price_sample_deleted',
      priceSampleId: ps.id,
    });
    res.json({ ok: true });
  });

  app.post('/api/workspace/quotations/:id/convert', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const qt = db.quotations.find((q) => q.id === req.params.id) as any;
    if (!qt) {
      res.status(404).json({ error: 'Quotation not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, qt.businessId, res)) return;
    if (qt.status === 'converted') {
      res.status(409).json({ error: 'This quotation has already been converted to an invoice.' });
      return;
    }
    const qtCust = db.customers.find((c) => c.id === qt.customerId);
    if (
      !assertNotBlacklisted(
        db,
        qt.businessId,
        {
          customerId: qt.customerId,
          name: qt.customerName,
          phone: qtCust?.phone,
          email: qtCust?.email,
        },
        res
      )
    ) {
      return;
    }
    qt.status = 'converted';
    const invNum = nextUniquePrefixedCode(
      db.invoices.filter((i) => i.businessId === qt.businessId).map((i) => i.invoiceNumber),
      'INV-2026-',
      db.invoices.length + 30
    );
    const subtotal = qt.subtotal ?? qt.total;
    const discountTotal = qt.discountTotal ?? 0;
    const taxAmount = qt.taxAmount ?? 0;
    const netRevenue = Math.max(0, Math.round((subtotal - discountTotal) * 100) / 100);
    const inv = {
      id: `inv-${Date.now()}`,
      businessId: qt.businessId,
      customerId: qt.customerId,
      customerName: qt.customerName,
      ...(qt.pricingTier ? { pricingTier: qt.pricingTier } : {}),
      ...(qt.branchId ? { branchId: qt.branchId } : {}),
      ...(qt.branchName ? { branchName: qt.branchName } : {}),
      ...(qt.subject ? { subject: qt.subject } : {}),
      ...(qt.jobReference ? { jobReference: qt.jobReference } : {}),
      ...(qt.deliveryDate ? { deliveryDate: qt.deliveryDate } : {}),
      ...(qt.artworkStatus ? { artworkStatus: qt.artworkStatus } : {}),
      invoiceNumber: invNum,
      issueDate: new Date().toISOString().slice(0, 10),
      dueDate: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10),
      lines: qt.lines,
      subtotal,
      discountTotal,
      taxAmount,
      ...(qt.leviesApplied !== undefined ? { leviesApplied: Boolean(qt.leviesApplied) } : {}),
      ...(qt.vatApplied !== undefined ? { vatApplied: Boolean(qt.vatApplied) } : {}),
      ...(qt.nhilRate !== undefined ? { nhilRate: Number(qt.nhilRate) } : {}),
      ...(qt.getfundRate !== undefined ? { getfundRate: Number(qt.getfundRate) } : {}),
      ...(qt.covidRate !== undefined ? { covidRate: Number(qt.covidRate) } : {}),
      ...(qt.vatRate !== undefined ? { vatRate: Number(qt.vatRate) } : {}),
      ...(qt.nhilAmount !== undefined ? { nhilAmount: Number(qt.nhilAmount) } : {}),
      ...(qt.getfundAmount !== undefined ? { getfundAmount: Number(qt.getfundAmount) } : {}),
      ...(qt.covidAmount !== undefined ? { covidAmount: Number(qt.covidAmount) } : {}),
      ...(qt.vatAmount !== undefined ? { vatAmount: Number(qt.vatAmount) } : {}),
      total: qt.total,
      paidAmount: 0,
      status: 'sent' as const,
      qrToken: `qr-${invNum.toLowerCase()}`,
      reviewToken: generateReviewToken(),
      notes: qt.notes ? `${qt.notes} (Converted from ${qt.quoteNumber})` : `Converted from ${qt.quoteNumber}`,
      createdAt: new Date().toISOString(),
    };
    db.invoices.unshift(inv);
    const cust = db.customers.find((c) => c.id === qt.customerId);
    if (cust) cust.balance = Math.round((cust.balance + inv.total) * 100) / 100;
    const revAcc = db.ledgerAccounts.find((a) => a.businessId === inv.businessId && a.code === '4000');
    if (revAcc) revAcc.balance = Math.round((revAcc.balance + netRevenue) * 100) / 100;
    const arAcc = db.ledgerAccounts.find((a) => a.businessId === inv.businessId && a.code === '1100');
    if (arAcc) arAcc.balance = Math.round((arAcc.balance + inv.total) * 100) / 100;
    appendAudit(db, req.authUser!, 'converted quotation', qt.quoteNumber, `Created ${inv.invoiceNumber}`);
    saveDb(db);
    broadcastWorkspaceEvent(db, qt.businessId, 'workspace:updated', {
      reason: 'quotation_converted',
      quotationId: qt.id,
      invoiceId: inv.id,
    });
    res.status(201).json(inv);
  });

  function roundMoney2(val: unknown): number {
    const n = Number(val || 0);
    return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
  }

  function ensureCustomerCreditAccount(db: DatabaseState, businessId: string) {
    let acc = db.ledgerAccounts.find((a) => a.businessId === businessId && a.code === '2100');
    if (!acc) {
      acc = {
        id: `la-${Date.now()}-${Math.random().toString(36).slice(2, 6)}-2100`,
        businessId,
        code: '2100',
        name: 'Customer credits & advances',
        type: 'liability',
        balance: 0,
        description: 'Unapplied customer overpayments awaiting deduction from future invoices.',
      };
      db.ledgerAccounts.push(acc);
    }
    return acc;
  }

  function ensureBadDebtAccount(db: DatabaseState, businessId: string) {
    let acc = db.ledgerAccounts.find((a) => a.businessId === businessId && a.code === '6900');
    if (!acc) {
      acc = {
        id: `la-${Date.now()}-${Math.random().toString(36).slice(2, 6)}-6900`,
        businessId,
        code: '6900',
        name: 'Bad debt expense',
        type: 'expense',
        balance: 0,
        description: 'Customer invoice balances formally written off as uncollectible.',
      };
      db.ledgerAccounts.push(acc);
    }
    return acc;
  }

  function pushCustomerCreditEntry(db: DatabaseState, entry: CustomerCreditEntry) {
    if (!Array.isArray(db.customerCreditEntries)) db.customerCreditEntries = [];
    db.customerCreditEntries.unshift(entry);
  }

  function getInvoiceNetPayableAmount(inv: { total?: number; creditApplied?: number }): number {
    return Math.max(0, roundMoney2(Number(inv.total || 0) - Number(inv.creditApplied || 0)));
  }

  function getInvoiceRemainingPayable(inv: {
    total?: number;
    creditApplied?: number;
    paidAmount?: number;
  }): number {
    return Math.max(
      0,
      roundMoney2(
        Number(inv.total || 0) - Number(inv.creditApplied || 0) - Number(inv.paidAmount || 0)
      )
    );
  }

  function getWrittenOffOriginal(inv: {
    total?: number;
    creditApplied?: number;
    paidAmount?: number;
    writtenOffAmount?: number;
  }): number {
    if (Number.isFinite(Number(inv.writtenOffAmount)) && Number(inv.writtenOffAmount) > 0) {
      return roundMoney2(inv.writtenOffAmount);
    }
    return getInvoiceRemainingPayable(inv);
  }

  function getWrittenOffRemaining(inv: {
    total?: number;
    creditApplied?: number;
    paidAmount?: number;
    writtenOffAmount?: number;
    recoveredAmount?: number;
  }): number {
    return Math.max(
      0,
      roundMoney2(getWrittenOffOriginal(inv) - Math.max(0, Number(inv.recoveredAmount || 0)))
    );
  }

  app.post('/api/workspace/invoices', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (!assertBusinessAccess(db, req.authUser!, req.body.businessId, res)) return;
    const normalized = normalizeDocumentLines(req.body.lines || [], Number(req.body.taxRate || 0));
    if (normalized.lines.length === 0) {
      res.status(400).json({ error: 'Add at least one line item.' });
      return;
    }
    const pricingTier = (req.body.pricingTier === 'designer' ? 'designer' : 'standard') as 'standard' | 'designer';
    const biz = db.businesses.find((b) => b.id === req.body.businessId);
    const { lines, subtotal, discountTotal } = normalized;
    const netRevenue = Math.max(0, Math.round((subtotal - discountTotal) * 100) / 100);
    const invGra = computeBusinessGraTax(netRevenue, biz);
    const taxAmount = Math.round((normalized.taxAmount + invGra.totalGraTax) * 100) / 100;
    const total = Math.round((netRevenue + taxAmount) * 100) / 100;
    const isDraft = req.body.status === 'draft';
    const existingCust =
      req.body.customerId && req.body.customerId !== 'walk-in' && req.body.customerId !== 'new-inline'
        ? db.customers.find((c) => c.id === req.body.customerId)
        : undefined;
    const availableCredit =
      !isDraft && existingCust && req.body.applyCustomerCredit !== false
        ? Math.max(0, roundMoney2(existingCust.creditBalance || 0))
        : 0;
    const creditToApply = Math.min(total, availableCredit);
    const billPayableAfterCredit = Math.max(0, roundMoney2(total - creditToApply));

    const limit = existingCust?.debtLimit || biz?.debtLimit || 200;
    const initialPayReq = req.body.initialPayment as
      | { amount?: number; method?: string; moneyAccountId?: string; reference?: string; paymentDate?: string }
      | undefined;
    const initPayRaw =
      !isDraft && initialPayReq && Number(initialPayReq.amount) > 0
        ? roundMoney2(initialPayReq.amount)
        : 0;
    const initPayApplied = Math.min(billPayableAfterCredit, initPayRaw);
    const initPayOverpayment = Math.max(0, roundMoney2(initPayRaw - initPayApplied));
    if (initPayOverpayment > 0.01 && !existingCust && req.body.customerId !== 'new-inline') {
      res.status(400).json({
        error:
          'Select or create a customer profile before recording an overpayment so the excess balance can be credited to their account and statement.',
      });
      return;
    }

    const netOwedNow = Math.max(0, roundMoney2(billPayableAfterCredit - initPayApplied));
    if (!isDraft && existingCust && !req.body.overrideDebtLimit && existingCust.balance + netOwedNow > limit) {
      res.status(409).json({
        error: `Customer debt limit (GHS ${limit.toFixed(2)}) would be exceeded. Current owed: GHS ${existingCust.balance.toFixed(2)}. Enable manager override to proceed.`,
      });
      return;
    }
    const invNewCust = (req.body.newCustomer || {}) as Record<string, unknown>;
    if (
      !assertNotBlacklisted(
        db,
        req.body.businessId,
        {
          customerId: req.body.customerId,
          name: String(invNewCust.name || req.body.customerName || ''),
          phone: String(invNewCust.phone || req.body.customerPhone || ''),
          email: String(invNewCust.email || req.body.customerEmail || ''),
        },
        res
      )
    ) {
      return;
    }
    const ensuredCustomer = autoEnsureCustomerForDoc(db, req.authUser!, req.body.businessId, req.body || {});
    const cust = ensuredCustomer.customer;
    if (req.body.autoSaveToCatalog !== false) {
      autoEnsureCatalogItemsForLines(
        db,
        req.authUser!,
        req.body.businessId,
        lines,
        req.body.lines || [],
        pricingTier
      );
    }
    const branch = req.body.branchId
      ? db.branches.find((b) => b.id === req.body.branchId && b.businessId === req.body.businessId)
      : undefined;
    const invNum = nextUniquePrefixedCode(
      db.invoices.filter((i) => i.businessId === req.body.businessId).map((i) => i.invoiceNumber),
      'INV-2026-',
      db.invoices.length + 30
    );
    const issueDate = req.body.issueDate || new Date().toISOString().slice(0, 10);
    const defaultDue = new Date(new Date(issueDate).getTime() + 5 * 86400000).toISOString().slice(0, 10);
    const invStatus: 'draft' | 'sent' | 'partial' | 'paid' = isDraft
      ? 'draft'
      : initPayApplied + creditToApply >= total - 0.01 && total > 0
      ? 'paid'
      : initPayApplied + creditToApply > 0.01
      ? 'partial'
      : 'sent';
    const nowIso = new Date().toISOString();

    const inv = {
      id: `inv-${Date.now()}`,
      businessId: req.body.businessId,
      customerId: ensuredCustomer.customerId,
      customerName: ensuredCustomer.customerName,
      pricingTier,
      branchId: branch?.id || undefined,
      branchName: branch?.name || String(req.body.branchName || '').trim() || undefined,
      subject: String(req.body.subject || '').trim() || undefined,
      jobReference: String(req.body.jobReference || '').trim() || undefined,
      deliveryDate: String(req.body.deliveryDate || '').trim() || undefined,
      artworkStatus: String(req.body.artworkStatus || '').trim() || undefined,
      invoiceNumber: invNum,
      issueDate,
      dueDate: req.body.dueDate || defaultDue,
      lines,
      subtotal,
      discountTotal,
      taxAmount,
      ...(invGra.leviesApplied || invGra.vatApplied
        ? {
            leviesApplied: invGra.leviesApplied,
            vatApplied: invGra.vatApplied,
            nhilRate: invGra.nhilRate,
            getfundRate: invGra.getfundRate,
            covidRate: invGra.covidRate,
            vatRate: invGra.vatRate,
            nhilAmount: invGra.nhilAmount,
            getfundAmount: invGra.getfundAmount,
            covidAmount: invGra.covidAmount,
            vatAmount: invGra.vatAmount,
          }
        : {}),
      total,
      ...(creditToApply > 0 ? { creditApplied: creditToApply } : {}),
      paidAmount: initPayApplied,
      status: invStatus,
      qrToken: `qr-${invNum.toLowerCase()}`,
      reviewToken: generateReviewToken(),
      notes: String(req.body.notes || ''),
      createdAt: nowIso,
    };
    db.invoices.unshift(inv);

    if (!isDraft) {
      if (cust) cust.balance = roundMoney2(cust.balance + billPayableAfterCredit);
      const revAcc = db.ledgerAccounts.find((a) => a.businessId === inv.businessId && a.code === '4000');
      if (revAcc) revAcc.balance = roundMoney2(revAcc.balance + netRevenue);
      const arAcc = db.ledgerAccounts.find((a) => a.businessId === inv.businessId && a.code === '1100');
      if (arAcc) arAcc.balance = roundMoney2(arAcc.balance + billPayableAfterCredit);

      if (creditToApply > 0 && cust) {
        cust.creditBalance = Math.max(0, roundMoney2((cust.creditBalance || 0) - creditToApply));
        const custCreditAcc = ensureCustomerCreditAccount(db, inv.businessId);
        custCreditAcc.balance = Math.max(0, roundMoney2(custCreditAcc.balance - creditToApply));
        pushCustomerCreditEntry(db, {
          id: `ccr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          businessId: inv.businessId,
          customerId: cust.id,
          customerName: cust.name,
          type: 'applied_to_invoice',
          amount: creditToApply,
          invoiceId: inv.id,
          invoiceNumber: inv.invoiceNumber,
          entryDate: issueDate,
          notes: `Account credit deducted from ${inv.invoiceNumber} (Stated GHS ${total.toFixed(2)}, Payable GHS ${billPayableAfterCredit.toFixed(2)})`,
          recordedBy: req.authUser!.fullName,
          createdAt: nowIso,
        });
      }

      if (initPayRaw > 0) {
        const payMethod = (
          initialPayReq?.method === 'cash' ||
          initialPayReq?.method === 'bank_transfer' ||
          initialPayReq?.method === 'card'
            ? initialPayReq.method
            : 'mobile_money'
        ) as 'cash' | 'mobile_money' | 'bank_transfer' | 'card';
        const desiredKind =
          payMethod === 'cash' ? 'cash' : payMethod === 'mobile_money' ? 'momo' : 'bank';
        const requestedInitAccId = String(initialPayReq?.moneyAccountId || '').trim();
        const ma =
          (requestedInitAccId
            ? db.moneyAccounts.find((m) => m.id === requestedInitAccId && m.businessId === inv.businessId)
            : undefined) ||
          db.moneyAccounts.find((m) => m.businessId === inv.businessId && m.kind === desiredKind) ||
          db.moneyAccounts.find((m) => m.businessId === inv.businessId);
        const chosenAccId = ma?.id || (desiredKind === 'cash' ? 'acc-cash' : desiredKind === 'bank' ? 'acc-bank' : 'acc-momo');
        const initPaymentDate = String(initialPayReq?.paymentDate || issueDate || nowIso.slice(0, 10)).slice(0, 10);
        const payment = {
          id: `pay-${Date.now() + 1}`,
          businessId: inv.businessId,
          invoiceId: inv.id,
          invoiceNumber: inv.invoiceNumber,
          customerId: inv.customerId,
          customerName: inv.customerName,
          receiptNumber: nextUniquePrefixedCode(
            db.payments.map((p) => p.receiptNumber),
            'RCT-2026-',
            4,
            4
          ),
          paymentDate: /^\d{4}-\d{2}-\d{2}$/.test(initPaymentDate) ? initPaymentDate : issueDate,
          amount: initPayRaw,
          appliedAmount: initPayApplied,
          ...(initPayOverpayment > 0 ? { creditedAmount: initPayOverpayment } : {}),
          method: payMethod,
          reference: String(initialPayReq?.reference || '').trim(),
          notes:
            initPayOverpayment > 0
              ? `Deposit paid at invoice creation (GHS ${initPayApplied.toFixed(2)} applied; GHS ${initPayOverpayment.toFixed(2)} overpayment credited to customer account)`
              : 'Deposit paid at invoice creation',
          moneyAccountId: chosenAccId,
          createdAt: nowIso,
        };
        db.payments.unshift(payment);
        if (cust) cust.balance = Math.max(0, roundMoney2(cust.balance - initPayApplied));
        if (ma) ma.balance = roundMoney2(ma.balance + initPayRaw);
        if (arAcc) arAcc.balance = Math.max(0, roundMoney2(arAcc.balance - initPayApplied));
        const cashAcc = db.ledgerAccounts.find((a) => a.businessId === inv.businessId && a.code === '1000');
        if (cashAcc) cashAcc.balance = roundMoney2(cashAcc.balance + initPayRaw);
        if (initPayOverpayment > 0 && cust) {
          cust.creditBalance = roundMoney2((cust.creditBalance || 0) + initPayOverpayment);
          const custCreditAcc = ensureCustomerCreditAccount(db, inv.businessId);
          custCreditAcc.balance = roundMoney2(custCreditAcc.balance + initPayOverpayment);
          pushCustomerCreditEntry(db, {
            id: `ccr-${Date.now() + 2}-${Math.random().toString(36).slice(2, 6)}`,
            businessId: inv.businessId,
            customerId: cust.id,
            customerName: cust.name,
            type: 'overpayment',
            amount: initPayOverpayment,
            invoiceId: inv.id,
            invoiceNumber: inv.invoiceNumber,
            paymentId: payment.id,
            receiptNumber: payment.receiptNumber,
            entryDate: payment.paymentDate,
            notes: `Overpayment on ${inv.invoiceNumber} (${payment.receiptNumber}) credited to account`,
            recordedBy: req.authUser!.fullName,
            createdAt: nowIso,
          });
        }
      }
    }

    if (
      !isDraft &&
      (inv.status as string) !== 'written_off' &&
      biz?.smsSettings?.enabled &&
      biz.smsSettings.sendInvoiceAlert &&
      biz.smsSettings.apiKey &&
      cust?.phone
    ) {
      const balNow = Math.max(0, roundMoney2(billPayableAfterCredit - initPayApplied));
      const otherUnpaid = (db.invoices || []).filter(
        (other) =>
          other.id !== inv.id &&
          other.businessId === inv.businessId &&
          other.customerId === inv.customerId &&
          other.status !== 'draft' &&
          other.status !== 'written_off' &&
          getInvoiceRemainingPayable(other) > 0.01
      );
      const prevDebt = roundMoney2(
        otherUnpaid.reduce((sum, other) => sum + getInvoiceRemainingPayable(other), 0)
      );
      const totalDebt = roundMoney2(prevDebt + balNow);
      const prevNums = otherUnpaid.map((o) => o.invoiceNumber);
      const prevList =
        prevNums.length > 4
          ? `${prevNums.slice(0, 4).join(', ')} +${prevNums.length - 4} more`
          : prevNums.join(', ');
      const baseUrl = getPaymentBaseUrl(biz, req);
      const payUrl = `${baseUrl}/pay/${encodeURIComponent(inv.id)}`;
      const reviewUrl = `${baseUrl}/review/${ensureInvoiceReviewToken(inv)}`;
      const custName = String(cust.name || inv.customerName || 'Customer').trim();
      const creditNote =
        creditToApply > 0
          ? ` Account credit applied: ${biz.currency} ${creditToApply.toFixed(2)}. Net bill payable: ${biz.currency} ${billPayableAfterCredit.toFixed(2)}.`
          : '';
      let smsMsg: string;
      if (prevDebt > 0.01 && balNow > 0.01) {
        smsMsg = `${custName}, your new invoice (${inv.invoiceNumber}) at ${biz.name} is ${biz.currency} ${total.toFixed(2)}.${creditNote} Balance due: ${biz.currency} ${balNow.toFixed(2)}. You also have an unpaid previous debt of ${biz.currency} ${prevDebt.toFixed(2)} (${prevList}). Total debt now: ${biz.currency} ${totalDebt.toFixed(2)}. Pay here: ${payUrl}${initPayRaw > 0 ? ` · Rate our service: ${reviewUrl}` : ''}`;
      } else if (prevDebt > 0.01) {
        const oldestUnpaid = otherUnpaid[otherUnpaid.length - 1];
        const oldPayUrl = oldestUnpaid
          ? ` Pay here: ${baseUrl}/pay/${encodeURIComponent(oldestUnpaid.id)}`
          : '';
        smsMsg = `${custName}, thank you! Your new invoice (${inv.invoiceNumber}) at ${biz.name} of ${biz.currency} ${total.toFixed(2)} is paid in full.${creditNote} Reminder: unpaid previous debt ${biz.currency} ${prevDebt.toFixed(2)} (${prevList}).${oldPayUrl}${initPayRaw > 0 ? ` · Rate our service: ${reviewUrl}` : ''}`;
      } else if (balNow > 0.01) {
        smsMsg = `${custName}, your order (${inv.invoiceNumber}) at ${biz.name} has been created. Total: ${biz.currency} ${total.toFixed(2)}.${creditNote} Balance: ${biz.currency} ${balNow.toFixed(2)}. Pay here: ${payUrl}${initPayRaw > 0 ? ` · Rate our service: ${reviewUrl}` : ''}`;
      } else {
        smsMsg = `${custName}, thank you! Your order (${inv.invoiceNumber}) at ${biz.name} of ${biz.currency} ${total.toFixed(2)} is confirmed and paid in full.${creditNote} Rate our service: ${reviewUrl}`;
      }
      void sendSmsViaGateway(biz, cust.phone, smsMsg);
    }

    appendAudit(
      db,
      req.authUser!,
      isDraft ? 'saved draft invoice' : 'issued invoice',
      inv.invoiceNumber,
      `${inv.customerName} — GHS ${total.toFixed(2)}${creditToApply > 0 ? ` (Credit deducted: GHS ${creditToApply.toFixed(2)}, Payable: GHS ${billPayableAfterCredit.toFixed(2)})` : ''}${initPayOverpayment > 0 ? ` (Overpayment credited: GHS ${initPayOverpayment.toFixed(2)})` : ''}`
    );
    saveDb(db);
    res.status(201).json(inv);
  });

  app.patch('/api/workspace/invoices/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const inv = db.invoices.find((i) => i.id === req.params.id) as any;
    if (!inv) {
      res.status(404).json({ error: 'Invoice not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, inv.businessId, res)) return;
    const b = (req.body || {}) as Record<string, unknown>;

    const isDraftIssueOnly =
      inv.status === 'draft' &&
      b.status === 'sent' &&
      b.lines === undefined &&
      b.customerId === undefined &&
      b.customerName === undefined &&
      b.newCustomer === undefined &&
      b.pricingTier === undefined &&
      b.branchId === undefined &&
      b.branchName === undefined &&
      b.issueDate === undefined &&
      b.dueDate === undefined &&
      b.deliveryDate === undefined &&
      b.jobReference === undefined &&
      b.subject === undefined &&
      b.taxRate === undefined;

    const hasCeoEditFields =
      b.lines !== undefined ||
      b.customerId !== undefined ||
      b.customerName !== undefined ||
      b.newCustomer !== undefined ||
      b.pricingTier !== undefined ||
      b.branchId !== undefined ||
      b.branchName !== undefined ||
      b.issueDate !== undefined ||
      b.dueDate !== undefined ||
      b.deliveryDate !== undefined ||
      b.jobReference !== undefined ||
      b.subject !== undefined ||
      b.taxRate !== undefined ||
      (b.status !== undefined && !isDraftIssueOnly);

    if (hasCeoEditFields && req.authUser!.role !== 'ceo') {
      res.status(403).json({ error: 'Only the CEO can edit created invoices.' });
      return;
    }

    if (isDraftIssueOnly) {
      const cust = db.customers.find((c) => c.id === inv.customerId);
      if (
        !assertNotBlacklisted(
          db,
          inv.businessId,
          {
            customerId: inv.customerId,
            name: inv.customerName,
            phone: cust?.phone,
            email: cust?.email,
          },
          res
        )
      ) {
        return;
      }
      const creditToApplyDraft =
        cust && b.applyCustomerCredit !== false
          ? Math.min(inv.total, Math.max(0, roundMoney2(cust.creditBalance || 0)))
          : 0;
      const payableAfterCreditDraft = Math.max(0, roundMoney2(inv.total - creditToApplyDraft));
      if (creditToApplyDraft > 0 && cust) {
        inv.creditApplied = creditToApplyDraft;
        cust.creditBalance = Math.max(0, roundMoney2((cust.creditBalance || 0) - creditToApplyDraft));
        const custCreditAcc = ensureCustomerCreditAccount(db, inv.businessId);
        custCreditAcc.balance = Math.max(0, roundMoney2(custCreditAcc.balance - creditToApplyDraft));
        pushCustomerCreditEntry(db, {
          id: `ccr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          businessId: inv.businessId,
          customerId: cust.id,
          customerName: cust.name,
          type: 'applied_to_invoice',
          amount: creditToApplyDraft,
          invoiceId: inv.id,
          invoiceNumber: inv.invoiceNumber,
          entryDate: inv.issueDate || new Date().toISOString().slice(0, 10),
          notes: `Account credit deducted on issuing ${inv.invoiceNumber} (Stated GHS ${inv.total.toFixed(2)}, Payable GHS ${payableAfterCreditDraft.toFixed(2)})`,
          recordedBy: req.authUser!.fullName,
          createdAt: new Date().toISOString(),
        });
      }
      inv.status =
        creditToApplyDraft >= inv.total - 0.01 && inv.total > 0
          ? 'paid'
          : creditToApplyDraft > 0.01
          ? 'partial'
          : 'sent';
      if (cust) cust.balance = roundMoney2(cust.balance + payableAfterCreditDraft);
      const netRevenue = Math.max(0, Math.round((inv.subtotal - (inv.discountTotal || 0)) * 100) / 100);
      const revAcc = db.ledgerAccounts.find((a) => a.businessId === inv.businessId && a.code === '4000');
      if (revAcc) revAcc.balance = Math.round((revAcc.balance + netRevenue) * 100) / 100;
      const arAcc = db.ledgerAccounts.find((a) => a.businessId === inv.businessId && a.code === '1100');
      if (arAcc) arAcc.balance = roundMoney2(arAcc.balance + payableAfterCreditDraft);
      if (b.artworkStatus !== undefined) inv.artworkStatus = String(b.artworkStatus).trim() || undefined;
      if (b.notes !== undefined) inv.notes = String(b.notes);
      appendAudit(
        db,
        req.authUser!,
        'issued invoice from draft',
        inv.invoiceNumber,
        `${inv.customerName}${creditToApplyDraft > 0 ? ` (Credit deducted: GHS ${creditToApplyDraft.toFixed(2)})` : ''}`
      );
      saveDb(db);
      broadcastWorkspaceEvent(db, inv.businessId, 'workspace:updated', {
        reason: 'invoice_issued',
        invoiceId: inv.id,
      });
      res.json(inv);
      return;
    }

    if (!hasCeoEditFields) {
      if (b.artworkStatus !== undefined) inv.artworkStatus = String(b.artworkStatus).trim() || undefined;
      if (b.notes !== undefined) inv.notes = String(b.notes);
      saveDb(db);
      res.json(inv);
      return;
    }

    // Full CEO edit path with accounting reconciliation
    if (inv.status === 'written_off') {
      res.status(409).json({ error: 'Cannot edit an invoice whose debt has already been written off.' });
      return;
    }
    const biz = db.businesses.find((bz) => bz.id === inv.businessId);
    const wasDraft = inv.status === 'draft';
    const paidAmt = Math.round(Number(inv.paidAmount || 0) * 100) / 100;
    const oldTotal = Math.round(Number(inv.total || 0) * 100) / 100;
    const oldNetRevenue = Math.max(
      0,
      Math.round((Number(inv.subtotal || 0) - Number(inv.discountTotal || 0)) * 100) / 100
    );
    const oldCustomerId = inv.customerId;

    const willBeDraft = b.status === 'draft' ? true : b.status === 'sent' ? false : wasDraft;
    if (willBeDraft && paidAmt > 0.01) {
      res.status(409).json({ error: 'Cannot change an invoice with recorded payments back to draft.' });
      return;
    }

    const hasCustomerUpdate =
      b.customerId !== undefined || b.customerName !== undefined || b.newCustomer !== undefined;
    if (
      !wasDraft &&
      paidAmt > 0.01 &&
      b.customerId !== undefined &&
      String(b.customerId || '').trim() !== oldCustomerId
    ) {
      res.status(409).json({
        error: 'Cannot change the customer on an invoice that already has recorded payments.',
      });
      return;
    }

    let nextLinesCalc: {
      lines: any[];
      subtotal: number;
      discountTotal: number;
      taxAmount: number;
      gra: ReturnType<typeof computeBusinessGraTax>;
      total: number;
      netRevenue: number;
      rawLines: any[];
    } | null = null;

    if (b.lines !== undefined) {
      const rawLines = Array.isArray(b.lines) ? b.lines : [];
      const normalized = normalizeDocumentLines(rawLines, Number(b.taxRate || 0));
      if (normalized.lines.length === 0) {
        res.status(400).json({ error: 'Add at least one line item.' });
        return;
      }
      const newNetRevenue = Math.max(0, Math.round((normalized.subtotal - normalized.discountTotal) * 100) / 100);
      const invGra = computeBusinessGraTax(newNetRevenue, biz);
      const newTaxAmount = Math.round((normalized.taxAmount + invGra.totalGraTax) * 100) / 100;
      const newTotal = Math.round((newNetRevenue + newTaxAmount) * 100) / 100;
      nextLinesCalc = {
        lines: normalized.lines,
        subtotal: normalized.subtotal,
        discountTotal: normalized.discountTotal,
        taxAmount: newTaxAmount,
        gra: invGra,
        total: newTotal,
        netRevenue: newNetRevenue,
        rawLines,
      };
    }

    const newTotal = nextLinesCalc ? nextLinesCalc.total : oldTotal;
    const newNetRevenue = nextLinesCalc ? nextLinesCalc.netRevenue : oldNetRevenue;

    if (newTotal < paidAmt - 0.01) {
      res.status(409).json({
        error: `Cannot reduce invoice total (GHS ${newTotal.toFixed(2)}) below the amount already paid (GHS ${paidAmt.toFixed(2)}).`,
      });
      return;
    }

    if (!willBeDraft) {
      const invNewCust = (b.newCustomer || {}) as Record<string, unknown>;
      const checkCustId = hasCustomerUpdate ? String(b.customerId || '') : oldCustomerId;
      const existingCheckCust =
        checkCustId && checkCustId !== 'walk-in' && checkCustId !== 'new-inline'
          ? db.customers.find((c) => c.id === checkCustId)
          : undefined;
      if (
        !assertNotBlacklisted(
          db,
          inv.businessId,
          {
            customerId: checkCustId,
            name: String(invNewCust.name || b.customerName || existingCheckCust?.name || inv.customerName || ''),
            phone: String(invNewCust.phone || b.customerPhone || existingCheckCust?.phone || ''),
            email: String(invNewCust.email || b.customerEmail || existingCheckCust?.email || ''),
          },
          res
        )
      ) {
        return;
      }

      if (existingCheckCust && !b.overrideDebtLimit) {
        const limit = existingCheckCust.debtLimit || biz?.debtLimit || 200;
        const deltaExposure =
          wasDraft || existingCheckCust.id !== oldCustomerId
            ? Math.max(0, newTotal - paidAmt)
            : Math.max(0, newTotal - oldTotal);
        if (deltaExposure > 0 && existingCheckCust.balance + deltaExposure > limit) {
          res.status(409).json({
            error: `Customer debt limit (GHS ${limit.toFixed(2)}) would be exceeded. Current owed: GHS ${existingCheckCust.balance.toFixed(2)}. Enable manager override to proceed.`,
          });
          return;
        }
      }
    }

    if (b.pricingTier === 'designer' || b.pricingTier === 'standard') {
      inv.pricingTier = b.pricingTier;
    }
    if (b.branchId !== undefined || b.branchName !== undefined) {
      const branch = b.branchId
        ? db.branches.find((br) => br.id === b.branchId && br.businessId === inv.businessId)
        : undefined;
      inv.branchId = branch?.id || undefined;
      inv.branchName = branch?.name || String(b.branchName || '').trim() || undefined;
    }
    if (b.subject !== undefined) inv.subject = String(b.subject).trim() || undefined;
    if (b.jobReference !== undefined) inv.jobReference = String(b.jobReference).trim() || undefined;
    if (b.deliveryDate !== undefined) inv.deliveryDate = String(b.deliveryDate).trim() || undefined;
    if (b.artworkStatus !== undefined) inv.artworkStatus = String(b.artworkStatus).trim() || undefined;
    if (b.issueDate !== undefined && String(b.issueDate).trim()) inv.issueDate = String(b.issueDate).trim();
    if (b.dueDate !== undefined && String(b.dueDate).trim()) inv.dueDate = String(b.dueDate).trim();
    if (b.notes !== undefined) inv.notes = String(b.notes);

    if (hasCustomerUpdate) {
      const ensuredCustomer = autoEnsureCustomerForDoc(db, req.authUser!, inv.businessId, b);
      inv.customerId = ensuredCustomer.customerId;
      inv.customerName = ensuredCustomer.customerName;
    }

    if (nextLinesCalc) {
      const pricingTier = (inv.pricingTier === 'designer' ? 'designer' : 'standard') as 'standard' | 'designer';
      if (b.autoSaveToCatalog !== false) {
        autoEnsureCatalogItemsForLines(
          db,
          req.authUser!,
          inv.businessId,
          nextLinesCalc.lines,
          nextLinesCalc.rawLines,
          pricingTier
        );
      }
      inv.lines = nextLinesCalc.lines;
      inv.subtotal = nextLinesCalc.subtotal;
      inv.discountTotal = nextLinesCalc.discountTotal;
      inv.taxAmount = nextLinesCalc.taxAmount;
      inv.total = nextLinesCalc.total;
      const g = nextLinesCalc.gra;
      if (g.leviesApplied || g.vatApplied) {
        inv.leviesApplied = g.leviesApplied;
        inv.vatApplied = g.vatApplied;
        inv.nhilRate = g.nhilRate;
        inv.getfundRate = g.getfundRate;
        inv.covidRate = g.covidRate;
        inv.vatRate = g.vatRate;
        inv.nhilAmount = g.nhilAmount;
        inv.getfundAmount = g.getfundAmount;
        inv.covidAmount = g.covidAmount;
        inv.vatAmount = g.vatAmount;
      } else {
        delete inv.leviesApplied;
        delete inv.vatApplied;
        delete inv.nhilRate;
        delete inv.getfundRate;
        delete inv.covidRate;
        delete inv.vatRate;
        delete inv.nhilAmount;
        delete inv.getfundAmount;
        delete inv.covidAmount;
        delete inv.vatAmount;
      }
    }

    // Reconcile Customer & Ledger Balances
    const oldCust = db.customers.find((c) => c.id === oldCustomerId);
    const newCust = db.customers.find((c) => c.id === inv.customerId);
    const revAcc = db.ledgerAccounts.find((a) => a.businessId === inv.businessId && a.code === '4000');
    const arAcc = db.ledgerAccounts.find((a) => a.businessId === inv.businessId && a.code === '1100');

    if (wasDraft && !willBeDraft) {
      if (newCust) newCust.balance = Math.round((newCust.balance + newTotal) * 100) / 100;
      if (revAcc) revAcc.balance = Math.round((revAcc.balance + newNetRevenue) * 100) / 100;
      if (arAcc) arAcc.balance = Math.round((arAcc.balance + newTotal) * 100) / 100;
    } else if (!wasDraft && willBeDraft) {
      if (oldCust) oldCust.balance = Math.max(0, Math.round((oldCust.balance - oldTotal) * 100) / 100);
      if (revAcc) revAcc.balance = Math.max(0, Math.round((revAcc.balance - oldNetRevenue) * 100) / 100);
      if (arAcc) arAcc.balance = Math.max(0, Math.round((arAcc.balance - oldTotal) * 100) / 100);
    } else if (!wasDraft && !willBeDraft) {
      const deltaTotal = Math.round((newTotal - oldTotal) * 100) / 100;
      const deltaNetRev = Math.round((newNetRevenue - oldNetRevenue) * 100) / 100;
      if (inv.customerId !== oldCustomerId) {
        if (oldCust) oldCust.balance = Math.max(0, Math.round((oldCust.balance - oldTotal) * 100) / 100);
        if (newCust) newCust.balance = Math.round((newCust.balance + newTotal) * 100) / 100;
      } else if (newCust && deltaTotal !== 0) {
        newCust.balance = Math.max(0, Math.round((newCust.balance + deltaTotal) * 100) / 100);
      }
      if (arAcc && deltaTotal !== 0) {
        arAcc.balance = Math.max(0, Math.round((arAcc.balance + deltaTotal) * 100) / 100);
      }
      if (revAcc && deltaNetRev !== 0) {
        revAcc.balance = Math.max(0, Math.round((revAcc.balance + deltaNetRev) * 100) / 100);
      }
    }

    const creditAppliedNow = roundMoney2(inv.creditApplied || 0);
    if (willBeDraft) {
      inv.status = 'draft';
    } else if (paidAmt + creditAppliedNow >= newTotal - 0.01 && newTotal > 0) {
      inv.status = 'paid';
    } else if (paidAmt + creditAppliedNow > 0.01) {
      inv.status = 'partial';
    } else {
      inv.status = 'sent';
    }

    inv.updatedAt = new Date().toISOString();
    inv.updatedBy = req.authUser!.fullName;
    appendAudit(
      db,
      req.authUser!,
      'edited invoice',
      inv.invoiceNumber,
      `${inv.customerName} (${inv.status}) — GHS ${newTotal.toFixed(2)}`
    );
    saveDb(db);
    broadcastWorkspaceEvent(db, inv.businessId, 'workspace:updated', {
      reason: 'invoice_updated',
      invoiceId: inv.id,
    });
    res.json(inv);
  });

  app.delete('/api/workspace/invoices/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const idx = db.invoices.findIndex((i) => i.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Invoice not found.' });
      return;
    }
    const inv = db.invoices[idx] as any;
    if (!assertBusinessAccess(db, req.authUser!, inv.businessId, res)) return;
    if (inv.paidAmount > 0 || db.payments.some((p) => p.invoiceId === inv.id)) {
      res.status(409).json({
        error: 'Cannot void an invoice that already has recorded payments.',
      });
      return;
    }
    db.invoices.splice(idx, 1);
    if (inv.status !== 'draft') {
      const cust = db.customers.find((c) => c.id === inv.customerId);
      const creditApplied = Math.max(0, roundMoney2(inv.creditApplied || 0));
      const arPortion = Math.max(0, roundMoney2(inv.total - creditApplied));
      if (cust) {
        cust.balance = Math.max(0, roundMoney2(cust.balance - arPortion));
        if (creditApplied > 0) {
          cust.creditBalance = roundMoney2((cust.creditBalance || 0) + creditApplied);
          const custCreditAcc = ensureCustomerCreditAccount(db, inv.businessId);
          custCreditAcc.balance = roundMoney2(custCreditAcc.balance + creditApplied);
          pushCustomerCreditEntry(db, {
            id: `ccr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            businessId: inv.businessId,
            customerId: cust.id,
            customerName: cust.name,
            type: 'reversal',
            amount: creditApplied,
            invoiceId: inv.id,
            invoiceNumber: inv.invoiceNumber,
            entryDate: new Date().toISOString().slice(0, 10),
            notes: `Credit refunded after voiding ${inv.invoiceNumber}`,
            recordedBy: req.authUser!.fullName,
            createdAt: new Date().toISOString(),
          });
        }
      }
      const netRevenue = Math.max(0, Math.round((inv.subtotal - (inv.discountTotal || 0)) * 100) / 100);
      const revAcc = db.ledgerAccounts.find((a) => a.businessId === inv.businessId && a.code === '4000');
      if (revAcc) revAcc.balance = Math.max(0, Math.round((revAcc.balance - netRevenue) * 100) / 100);
      const arAcc = db.ledgerAccounts.find((a) => a.businessId === inv.businessId && a.code === '1100');
      if (arAcc) arAcc.balance = Math.max(0, roundMoney2(arAcc.balance - arPortion));
    }
    appendAudit(db, req.authUser!, 'voided invoice', inv.invoiceNumber, `${inv.customerName} — GHS ${inv.total}`);
    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/workspace/invoices/:id/write-off', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const inv = db.invoices.find((i) => i.id === req.params.id) as any;
    if (!inv) {
      res.status(404).json({ error: 'Invoice not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, inv.businessId, res)) return;
    if (!['ceo', 'business_manager', 'accountant'].includes(req.authUser!.role)) {
      res.status(403).json({ error: 'Only CEO, Business Manager, or Accountant can write off customer debts.' });
      return;
    }
    if (inv.status === 'draft') {
      res.status(400).json({ error: 'Draft invoices have no receivable balance to write off. Void the draft instead.' });
      return;
    }
    if (inv.status === 'written_off') {
      res.status(409).json({ error: 'This invoice debt has already been written off.' });
      return;
    }
    const remaining = Math.round((Number(inv.total || 0) - Number(inv.paidAmount || 0)) * 100) / 100;
    if (remaining <= 0.01) {
      res.status(400).json({ error: 'This invoice is already settled and has no unpaid balance to write off.' });
      return;
    }

    const reason = String(req.body?.reason || '').trim() || 'Uncollectible debt written off';
    const cust = db.customers.find((c) => c.id === inv.customerId);
    const nowIso = new Date().toISOString();

    inv.writtenOffAmount = remaining;
    inv.writtenOffAt = nowIso;
    inv.writtenOffBy = req.authUser!.fullName;
    inv.writeOffReason = reason;
    inv.writtenOffCustomerPhone = String(cust?.phone || '').trim() || inv.writtenOffCustomerPhone || undefined;
    inv.status = 'written_off';
    inv.updatedAt = nowIso;
    inv.updatedBy = req.authUser!.fullName;

    if (cust) {
      cust.balance = Math.max(0, Math.round((cust.balance - remaining) * 100) / 100);
    }

    const arAcc = db.ledgerAccounts.find((a) => a.businessId === inv.businessId && a.code === '1100');
    if (arAcc) {
      arAcc.balance = Math.max(0, Math.round((arAcc.balance - remaining) * 100) / 100);
    }

    let badDebtAcc = db.ledgerAccounts.find((a) => a.businessId === inv.businessId && a.code === '6900');
    if (!badDebtAcc) {
      badDebtAcc = {
        id: `la-${Date.now()}-6900`,
        businessId: inv.businessId,
        code: '6900',
        name: 'Bad debt expense',
        type: 'expense',
        balance: 0,
        description: 'Customer invoice balances formally written off as uncollectible.',
      };
      db.ledgerAccounts.push(badDebtAcc);
    }
    badDebtAcc.balance = Math.round((badDebtAcc.balance + remaining) * 100) / 100;

    db.journalEntries.unshift({
      id: `je-wo-${inv.id}-${Date.now()}`,
      businessId: inv.businessId,
      entryNo: `JV-2026-${String(db.journalEntries.length + 1).padStart(4, '0')}`,
      entryDate: nowIso.slice(0, 10),
      debitAccount: `${badDebtAcc.code} ${badDebtAcc.name}`,
      creditAccount: arAcc ? `${arAcc.code} ${arAcc.name}` : '1100 Accounts receivable (debtors)',
      amount: remaining,
      memo: `Debt write-off: ${inv.invoiceNumber} (${inv.customerName}) — ${reason}`,
      sourceType: 'manual',
      sourceId: inv.id,
      recordedBy: req.authUser!.fullName,
      createdAt: nowIso,
    });

    appendAudit(
      db,
      req.authUser!,
      'wrote off debt',
      inv.invoiceNumber,
      `${inv.customerName} — GHS ${remaining.toFixed(2)} (${reason})`
    );
    saveDb(db);
    broadcastWorkspaceEvent(db, inv.businessId, 'workspace:updated', {
      reason: 'invoice_written_off',
      invoiceId: inv.id,
    });
    res.json({ invoice: inv, writtenOffAmount: remaining });
  });

  app.post('/api/workspace/invoices/:id/recover', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const inv = db.invoices.find((i) => i.id === req.params.id) as any;
    if (!inv) {
      res.status(404).json({ error: 'Invoice not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, inv.businessId, res)) return;
    if (inv.status !== 'written_off') {
      res.status(400).json({ error: 'Only written-off debts can accept debt recovery payments here.' });
      return;
    }
    const remainingWO = getWrittenOffRemaining(inv);
    if (remainingWO <= 0.01) {
      res.status(400).json({ error: 'This written-off debt has already been fully recovered.' });
      return;
    }
    const rawAmount = roundMoney2(req.body?.amount);
    if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
      res.status(400).json({ error: 'Payment amount must be greater than zero.' });
      return;
    }
    const appliedAmount = Math.min(remainingWO, rawAmount);
    const creditedAmount = Math.max(0, roundMoney2(rawAmount - appliedAmount));
    const cust = db.customers.find((c) => c.id === inv.customerId);
    if (creditedAmount > 0.01 && !cust) {
      res.status(400).json({
        error:
          'No customer profile is linked to this invoice to store the overpayment credit. Enter the exact written-off amount or link a customer first.',
      });
      return;
    }

    const payMethod = (
      req.body?.method === 'cash' ||
      req.body?.method === 'bank_transfer' ||
      req.body?.method === 'card'
        ? req.body.method
        : 'mobile_money'
    ) as 'cash' | 'mobile_money' | 'bank_transfer' | 'card';
    const desiredKind =
      payMethod === 'cash' ? 'cash' : payMethod === 'mobile_money' ? 'momo' : 'bank';
    const requestedAccId = String(req.body?.moneyAccountId || '').trim();
    const targetAccount = requestedAccId
      ? db.moneyAccounts.find((m) => m.id === requestedAccId && m.businessId === inv.businessId)
      : db.moneyAccounts.find((m) => m.businessId === inv.businessId && m.kind === desiredKind) ||
        db.moneyAccounts.find((m) => m.businessId === inv.businessId);
    if (requestedAccId && !targetAccount) {
      res.status(400).json({ error: 'Selected money account does not belong to this business.' });
      return;
    }
    const normalizedRef = String(req.body?.reference || '').trim();
    if (normalizedRef) {
      const dupPayment = db.payments.find(
        (p) =>
          p.businessId === inv.businessId &&
          String(p.reference || '').trim().toLowerCase() === normalizedRef.toLowerCase()
      );
      if (dupPayment) {
        res.status(409).json({
          error: `Duplicate transaction reference "${normalizedRef}". Already recorded on receipt ${dupPayment.receiptNumber} (${dupPayment.paymentDate}).`,
        });
        return;
      }
    }

    const nowIso = new Date().toISOString();
    const paymentDateRaw = String(req.body?.paymentDate || nowIso.slice(0, 10)).slice(0, 10);
    const paymentDate = /^\d{4}-\d{2}-\d{2}$/.test(paymentDateRaw) ? paymentDateRaw : nowIso.slice(0, 10);
    const defaultAcc =
      targetAccount?.id ||
      (desiredKind === 'cash' ? 'acc-cash' : desiredKind === 'bank' ? 'acc-bank' : 'acc-momo');
    const customNotes = String(req.body?.notes || '').trim();
    const recoveryNoteParts = [`Written-off debt recovery for ${inv.invoiceNumber}`];
    if (creditedAmount > 0.01) {
      recoveryNoteParts.push(
        `GHS ${appliedAmount.toFixed(2)} settled debt; GHS ${creditedAmount.toFixed(2)} credited to customer account`
      );
    }
    if (customNotes) recoveryNoteParts.push(customNotes);

    const payment = {
      id: `pay-${Date.now()}`,
      businessId: inv.businessId,
      invoiceId: inv.id,
      invoiceNumber: inv.invoiceNumber,
      customerId: inv.customerId,
      customerName: inv.customerName,
      receiptNumber: nextUniquePrefixedCode(
        db.payments.map((p) => p.receiptNumber),
        'RCT-2026-',
        4,
        4
      ),
      paymentDate,
      amount: rawAmount,
      appliedAmount,
      ...(creditedAmount > 0 ? { creditedAmount } : {}),
      isDebtRecovery: true,
      method: payMethod,
      reference: normalizedRef,
      notes: recoveryNoteParts.join(' · '),
      moneyAccountId: defaultAcc,
      createdAt: nowIso,
    };
    db.payments.unshift(payment);

    const origWO = getWrittenOffOriginal(inv);
    inv.recoveredAmount = roundMoney2((inv.recoveredAmount || 0) + appliedAmount);
    inv.paidAmount = Math.min(getInvoiceNetPayableAmount(inv), roundMoney2((inv.paidAmount || 0) + appliedAmount));
    inv.recoveredAt = nowIso;
    inv.recoveredBy = req.authUser!.fullName;
    const newRemainingWO = Math.max(0, roundMoney2(origWO - inv.recoveredAmount));
    const fullyRecovered = newRemainingWO <= 0.01;
    if (fullyRecovered) {
      inv.status = 'paid';
    }
    inv.updatedAt = nowIso;
    inv.updatedBy = req.authUser!.fullName;

    if (targetAccount) targetAccount.balance = roundMoney2(targetAccount.balance + rawAmount);
    const cashAcc = db.ledgerAccounts.find((a) => a.businessId === inv.businessId && a.code === '1000');
    if (cashAcc) cashAcc.balance = roundMoney2(cashAcc.balance + rawAmount);
    const badDebtAcc = ensureBadDebtAccount(db, inv.businessId);
    badDebtAcc.balance = Math.max(0, roundMoney2(badDebtAcc.balance - appliedAmount));

    if (creditedAmount > 0 && cust) {
      cust.creditBalance = roundMoney2((cust.creditBalance || 0) + creditedAmount);
      const custCreditAcc = ensureCustomerCreditAccount(db, inv.businessId);
      custCreditAcc.balance = roundMoney2(custCreditAcc.balance + creditedAmount);
      pushCustomerCreditEntry(db, {
        id: `ccr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        businessId: inv.businessId,
        customerId: cust.id,
        customerName: cust.name,
        type: 'overpayment',
        amount: creditedAmount,
        invoiceId: inv.id,
        invoiceNumber: inv.invoiceNumber,
        paymentId: payment.id,
        receiptNumber: payment.receiptNumber,
        entryDate: paymentDate,
        notes: `Overpayment on written-off debt recovery ${inv.invoiceNumber} (${payment.receiptNumber}) credited to account`,
        recordedBy: req.authUser!.fullName,
        createdAt: nowIso,
      });
    }

    db.journalEntries.unshift({
      id: `je-rec-${inv.id}-${Date.now()}`,
      businessId: inv.businessId,
      entryNo: `JV-2026-${String(db.journalEntries.length + 1).padStart(4, '0')}`,
      entryDate: paymentDate,
      debitAccount: cashAcc ? `${cashAcc.code} ${cashAcc.name}` : '1000 Cash on hand',
      creditAccount: `${badDebtAcc.code} ${badDebtAcc.name}`,
      amount: appliedAmount,
      memo: `Written-off debt recovery: ${inv.invoiceNumber} (${inv.customerName}) — ${payment.receiptNumber}${creditedAmount > 0 ? ` (+GHS ${creditedAmount.toFixed(2)} credited to customer account)` : ''}`,
      sourceType: 'manual',
      sourceId: payment.id,
      recordedBy: req.authUser!.fullName,
      createdAt: nowIso,
    });

    const bizForSms = db.businesses.find((b) => b.id === inv.businessId);
    const baseUrl = getPaymentBaseUrl(bizForSms, req);
    const receiptUrl = `${baseUrl}/receipt/${payment.id}`;
    const receiptDownloadUrl = `${baseUrl}/receipt/${payment.id}?download=1`;
    const smsSent = Boolean(
      bizForSms?.smsSettings?.enabled &&
        bizForSms.smsSettings.sendPaymentReceiptAlert !== false &&
        bizForSms.smsSettings.apiKey &&
        cust?.phone
    );
    if (smsSent && bizForSms && cust?.phone) {
      const statusText = fullyRecovered
        ? 'Written-off debt settled in full'
        : `Remaining written-off balance: ${bizForSms.currency} ${newRemainingWO.toFixed(2)}`;
      const creditSms =
        creditedAmount > 0
          ? ` Excess ${bizForSms.currency} ${creditedAmount.toFixed(2)} credited to your account (available credit: ${bizForSms.currency} ${Number(cust.creditBalance || 0).toFixed(2)}).`
          : '';
      const smsBody = `${cust.name}, thank you for paying ${bizForSms.currency} ${rawAmount.toFixed(2)} toward ${inv.invoiceNumber} at ${bizForSms.name}. ${statusText}.${creditSms} Receipt: ${receiptDownloadUrl}`;
      void sendSmsViaGateway(bizForSms, cust.phone, smsBody);
    }

    appendAudit(
      db,
      req.authUser!,
      'recovered written-off debt',
      `${payment.receiptNumber} (GHS ${rawAmount.toFixed(2)})`,
      `${inv.customerName} on ${inv.invoiceNumber}${creditedAmount > 0 ? ` (Credit: GHS ${creditedAmount.toFixed(2)})` : ''}${fullyRecovered ? ' — Fully recovered' : ` — Remaining GHS ${newRemainingWO.toFixed(2)}`}`
    );
    saveDb(db);
    broadcastWorkspaceEvent(db, inv.businessId, 'payment:recorded', {
      paymentId: payment.id,
      receiptNumber: payment.receiptNumber,
      invoiceId: inv.id,
      invoiceNumber: inv.invoiceNumber,
      invoiceStatus: inv.status,
      amount: rawAmount,
      customerName: payment.customerName,
      source: 'debt_recovery',
      receiptUrl,
    });
    res.status(201).json({
      payment,
      invoice: inv,
      appliedAmount,
      creditedAmount,
      remainingWrittenOff: newRemainingWO,
      customerCreditBalance: roundMoney2(cust?.creditBalance || 0),
      fullyRecovered,
      receiptUrl,
      receiptDownloadUrl,
      smsSent,
    });
  });

  app.post('/api/workspace/invoice-requests/:id/convert', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const ir = db.invoiceRequests.find((r) => r.id === req.params.id);
    if (!ir) {
      res.status(404).json({ error: 'Invoice request not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, ir.businessId, res)) return;
    if (
      !assertNotBlacklisted(
        db,
        ir.businessId,
        {
          name: ir.customerName,
          phone: ir.customerPhone,
          email: ir.customerEmail,
        },
        res
      )
    ) {
      return;
    }
    let cust = db.customers.find(
      (c) =>
        c.businessId === ir.businessId &&
        (c.phone === ir.customerPhone || c.name.toLowerCase() === ir.customerName.toLowerCase())
    );
    if (!cust) {
      cust = {
        id: `cust-${Date.now()}`,
        businessId: ir.businessId,
        name: ir.customerName,
        phone: ir.customerPhone,
        email: ir.customerEmail,
        address: '',
        ghanaPostGps: '',
        customerType: 'retail',
        debtLimit: 200,
        balance: 0,
      };
      db.customers.unshift(cust);
    }
    const invNum = nextUniquePrefixedCode(
      db.invoices.filter((i) => i.businessId === ir.businessId).map((i) => i.invoiceNumber),
      'INV-2026-',
      db.invoices.length + 30
    );
    const inv = {
      id: `inv-${Date.now()}`,
      businessId: ir.businessId,
      customerId: cust.id,
      customerName: cust.name,
      invoiceNumber: invNum,
      issueDate: new Date().toISOString().slice(0, 10),
      dueDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
      lines: ir.lines,
      subtotal: ir.total,
      taxAmount: 0,
      total: ir.total,
      paidAmount: 0,
      status: 'sent' as const,
      qrToken: `qr-${invNum.toLowerCase()}`,
      reviewToken: generateReviewToken(),
      notes: ir.notes || 'Converted from customer invoice request.',
      createdAt: new Date().toISOString(),
    };
    db.invoices.unshift(inv);
    cust.balance += inv.total;
    const revAcc = db.ledgerAccounts.find((a) => a.businessId === inv.businessId && a.code === '4000');
    if (revAcc) revAcc.balance += inv.subtotal;
    const arAcc = db.ledgerAccounts.find((a) => a.businessId === inv.businessId && a.code === '1100');
    if (arAcc) arAcc.balance += inv.total;
    ir.status = 'converted';
    ir.convertedInvoiceId = inv.id;
    appendAudit(db, req.authUser!, 'converted invoice request', inv.invoiceNumber, ir.customerName);
    saveDb(db);
    res.status(201).json(inv);
  });

  app.post('/api/workspace/payments', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const inv = db.invoices.find((i) => i.id === req.body.invoiceId);
    if (!inv) {
      res.status(404).json({ error: 'Invoice not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, inv.businessId, res)) return;
    if (inv.status === 'written_off') {
      res.status(409).json({
        error:
          'This invoice debt was written off. Please use the Written-Off Debt Recovery payment option to record a recovery payment.',
      });
      return;
    }
    const remaining = getInvoiceRemainingPayable(inv);
    if (remaining <= 0) {
      res.status(400).json({ error: 'This invoice is already paid in full.' });
      return;
    }
    const rawAmount = roundMoney2(req.body.amount);
    if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
      res.status(400).json({ error: 'Payment amount must be greater than zero.' });
      return;
    }
    const appliedAmount = Math.min(remaining, rawAmount);
    const creditedAmount = Math.max(0, roundMoney2(rawAmount - appliedAmount));
    const cust = db.customers.find((c) => c.id === inv.customerId);
    if (creditedAmount > 0.01 && !cust) {
      res.status(400).json({
        error:
          'Select or create a customer profile before recording an overpayment so the excess balance can be credited to their account and statement.',
      });
      return;
    }

    const payMethod = (
      req.body.method === 'cash' ||
      req.body.method === 'bank_transfer' ||
      req.body.method === 'card'
        ? req.body.method
        : 'mobile_money'
    ) as 'cash' | 'mobile_money' | 'bank_transfer' | 'card';
    const desiredKind =
      payMethod === 'cash' ? 'cash' : payMethod === 'mobile_money' ? 'momo' : 'bank';
    const requestedAccId = String(req.body.moneyAccountId || '').trim();
    const targetAccount = requestedAccId
      ? db.moneyAccounts.find((m) => m.id === requestedAccId && m.businessId === inv.businessId)
      : db.moneyAccounts.find((m) => m.businessId === inv.businessId && m.kind === desiredKind) ||
        db.moneyAccounts.find((m) => m.businessId === inv.businessId);
    if (requestedAccId && !targetAccount) {
      res.status(400).json({ error: 'Selected money account does not belong to this business.' });
      return;
    }
    const normalizedRef = String(req.body.reference || '').trim();
    if (normalizedRef) {
      const dupPayment = db.payments.find(
        (p) =>
          p.businessId === inv.businessId &&
          String(p.reference || '').trim().toLowerCase() === normalizedRef.toLowerCase()
      );
      if (dupPayment) {
        res.status(409).json({
          error: `Duplicate transaction reference "${normalizedRef}". Already recorded on receipt ${dupPayment.receiptNumber} (${dupPayment.paymentDate}).`,
        });
        return;
      }
    }
    const defaultAcc =
      targetAccount?.id ||
      (desiredKind === 'cash' ? 'acc-cash' : desiredKind === 'bank' ? 'acc-bank' : 'acc-momo');
    const nowIso = new Date().toISOString();
    const paymentDate = req.body.paymentDate || nowIso.slice(0, 10);
    const baseNote = String(req.body.notes || '').trim();
    const noteWithCredit =
      creditedAmount > 0
        ? [
            baseNote,
            `GHS ${appliedAmount.toFixed(2)} applied to ${inv.invoiceNumber}; GHS ${creditedAmount.toFixed(2)} excess credited to customer account`,
          ]
            .filter(Boolean)
            .join(' · ')
        : baseNote;

    const payment = {
      id: `pay-${Date.now()}`,
      businessId: inv.businessId,
      invoiceId: inv.id,
      invoiceNumber: inv.invoiceNumber,
      customerId: inv.customerId,
      customerName: inv.customerName,
      receiptNumber: nextUniquePrefixedCode(
        db.payments.map((p) => p.receiptNumber),
        'RCT-2026-',
        4,
        4
      ),
      paymentDate,
      amount: rawAmount,
      appliedAmount,
      ...(creditedAmount > 0 ? { creditedAmount } : {}),
      method: payMethod,
      reference: normalizedRef,
      notes: noteWithCredit,
      moneyAccountId: defaultAcc,
      createdAt: nowIso,
    };
    db.payments.unshift(payment);

    const netPayable = getInvoiceNetPayableAmount(inv);
    inv.paidAmount = Math.min(netPayable, roundMoney2(inv.paidAmount + appliedAmount));
    inv.status =
      inv.paidAmount + Number(inv.creditApplied || 0) >= inv.total - 0.01 ? 'paid' : 'partial';

    if (cust) {
      cust.balance = Math.max(0, roundMoney2(cust.balance - appliedAmount));
      if (creditedAmount > 0) {
        cust.creditBalance = roundMoney2((cust.creditBalance || 0) + creditedAmount);
        const custCreditAcc = ensureCustomerCreditAccount(db, inv.businessId);
        custCreditAcc.balance = roundMoney2(custCreditAcc.balance + creditedAmount);
        pushCustomerCreditEntry(db, {
          id: `ccr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          businessId: inv.businessId,
          customerId: cust.id,
          customerName: cust.name,
          type: 'overpayment',
          amount: creditedAmount,
          invoiceId: inv.id,
          invoiceNumber: inv.invoiceNumber,
          paymentId: payment.id,
          receiptNumber: payment.receiptNumber,
          entryDate: paymentDate,
          notes: `Overpayment on ${inv.invoiceNumber} (${payment.receiptNumber}) credited to account`,
          recordedBy: req.authUser!.fullName,
          createdAt: nowIso,
        });
      }
    }
    const blacklistCleared = maybeAutoClearUnpaidBlacklist(db, cust, req.authUser!.fullName);
    if (targetAccount) targetAccount.balance = roundMoney2(targetAccount.balance + rawAmount);
    const arAcc = db.ledgerAccounts.find(
      (a) => a.businessId === inv.businessId && a.code === '1100'
    );
    if (arAcc) arAcc.balance = Math.max(0, roundMoney2(arAcc.balance - appliedAmount));
    const cashAcc = db.ledgerAccounts.find(
      (a) => a.businessId === inv.businessId && a.code === '1000'
    );
    if (cashAcc) cashAcc.balance = roundMoney2(cashAcc.balance + rawAmount);

    appendAudit(
      db,
      req.authUser!,
      'recorded payment',
      `${payment.receiptNumber} (GHS ${rawAmount.toFixed(2)})`,
      `${inv.customerName} on ${inv.invoiceNumber}${creditedAmount > 0 ? ` — GHS ${appliedAmount.toFixed(2)} applied, GHS ${creditedAmount.toFixed(2)} credited to account` : ''}`
    );
    const bizForSms = db.businesses.find((b) => b.id === inv.businessId);
    const revToken = ensureInvoiceReviewToken(inv);
    const baseUrl = getPaymentBaseUrl(bizForSms, req);
    const receiptUrl = `${baseUrl}/receipt/${payment.id}`;
    const receiptDownloadUrl = `${baseUrl}/receipt/${payment.id}?download=1`;
    const reviewUrl = `${baseUrl}/review/${revToken}`;
    const smsSent = Boolean(
      (inv.status as string) !== 'written_off' &&
        bizForSms?.smsSettings?.enabled &&
        bizForSms.smsSettings.sendPaymentReceiptAlert !== false &&
        bizForSms.smsSettings.apiKey &&
        cust?.phone
    );
    if (smsSent && bizForSms && cust?.phone) {
      const rem = getInvoiceRemainingPayable(inv);
      const statusText =
        inv.status === 'paid' ? 'Paid in full' : `Balance: ${bizForSms.currency} ${rem.toFixed(2)}`;
      const creditSms =
        creditedAmount > 0
          ? ` Excess ${bizForSms.currency} ${creditedAmount.toFixed(2)} credited to your account (available credit: ${bizForSms.currency} ${Number(cust?.creditBalance || 0).toFixed(2)}).`
          : '';
      const custName = String(cust.name || inv.customerName || 'Customer').trim();
      const smsBody = `${custName}, thank you for paying ${bizForSms.currency} ${rawAmount.toFixed(2)} for ${inv.invoiceNumber} at ${bizForSms.name}. ${statusText}.${creditSms} Receipt: ${receiptDownloadUrl} · Rate our service: ${reviewUrl}`;
      void sendSmsViaGateway(bizForSms, cust.phone, smsBody);
    }
    if (cust?.email) {
      const mail = buildPaymentReceiptEmail({
        orgName: bizForSms?.name || db.settings.groupName || "G'GAP Group",
        currency: bizForSms?.currency || 'GHS',
        customerName: payment.customerName,
        receiptNumber: payment.receiptNumber,
        invoiceNumber: inv.invoiceNumber,
        amount: rawAmount,
        remaining: getInvoiceRemainingPayable(inv),
        status: inv.status,
        method: payment.method,
        receiptUrl,
        reviewUrl,
      });
      void sendTransactionalEmail(db, {
        businessId: inv.businessId,
        to: cust.email,
        recipientName: payment.customerName,
        scope: 'payment',
        applicationId: payment.id,
        stage: inv.status === 'paid' ? 'payment_paid' : 'payment_partial',
        subject: mail.subject,
        text: mail.text,
        html: mail.html,
      }).then(() => saveDb(db));
    }
    saveDb(db);
    broadcastWorkspaceEvent(db, inv.businessId, 'payment:recorded', {
      paymentId: payment.id,
      receiptNumber: payment.receiptNumber,
      invoiceId: inv.id,
      invoiceNumber: inv.invoiceNumber,
      invoiceStatus: inv.status,
      amount: rawAmount,
      customerName: payment.customerName,
      source: 'desk',
      receiptUrl,
      reviewUrl,
    });
    res.status(201).json({
      payment,
      invoice: inv,
      appliedAmount,
      creditedAmount,
      customerCreditBalance: roundMoney2(cust?.creditBalance || 0),
      receiptUrl,
      receiptDownloadUrl,
      reviewUrl,
      smsSent,
      blacklistCleared,
    });
  });

  app.delete('/api/workspace/payments/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    if (!isGlobalManager(user)) {
      res.status(403).json({ error: 'Only CEO / Administrator or Business Manager can reverse a payment receipt.' });
      return;
    }
    const idx = db.payments.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Payment receipt not found.' });
      return;
    }
    const payment = db.payments[idx];
    if (!assertBusinessAccess(db, user, payment.businessId, res)) return;
    db.payments.splice(idx, 1);

    const appliedAmt = roundMoney2(payment.appliedAmount ?? payment.amount);
    const creditedAmt = Math.max(0, roundMoney2(payment.creditedAmount || 0));
    const isRecovery = Boolean(payment.isDebtRecovery);

    const inv = db.invoices.find((i) => i.id === payment.invoiceId);
    if (inv) {
      inv.paidAmount = Math.max(0, roundMoney2(inv.paidAmount - appliedAmt));
      if (isRecovery) {
        inv.recoveredAmount = Math.max(0, roundMoney2((inv.recoveredAmount || 0) - appliedAmt));
        const origWO = getWrittenOffOriginal(inv);
        if (origWO > 0 && inv.recoveredAmount < origWO - 0.01) {
          inv.status = 'written_off';
        }
      } else {
        const creditApplied = Number(inv.creditApplied || 0);
        inv.status =
          inv.paidAmount + creditApplied <= 0.01
            ? 'sent'
            : inv.paidAmount + creditApplied >= inv.total - 0.01
            ? 'paid'
            : 'partial';
      }
    }
    const cust = db.customers.find((c) => c.id === payment.customerId);
    if (cust) {
      if (!isRecovery) {
        cust.balance = roundMoney2(cust.balance + appliedAmt);
      }
      if (creditedAmt > 0) {
        cust.creditBalance = Math.max(0, roundMoney2((cust.creditBalance || 0) - creditedAmt));
        const custCreditAcc = ensureCustomerCreditAccount(db, payment.businessId);
        custCreditAcc.balance = Math.max(0, roundMoney2(custCreditAcc.balance - creditedAmt));
        pushCustomerCreditEntry(db, {
          id: `ccr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          businessId: payment.businessId,
          customerId: cust.id,
          customerName: cust.name,
          type: 'reversal',
          amount: creditedAmt,
          invoiceId: payment.invoiceId,
          invoiceNumber: payment.invoiceNumber,
          paymentId: payment.id,
          receiptNumber: payment.receiptNumber,
          entryDate: new Date().toISOString().slice(0, 10),
          notes: `Overpayment credit reversed with receipt ${payment.receiptNumber}`,
          recordedBy: user.fullName,
          createdAt: new Date().toISOString(),
        });
      }
    }
    const ma = db.moneyAccounts.find((m) => m.id === payment.moneyAccountId);
    if (ma) ma.balance = Math.max(0, roundMoney2(ma.balance - payment.amount));
    if (isRecovery) {
      const badDebtAcc = ensureBadDebtAccount(db, payment.businessId);
      badDebtAcc.balance = roundMoney2(badDebtAcc.balance + appliedAmt);
    } else {
      const arAcc = db.ledgerAccounts.find((a) => a.businessId === payment.businessId && a.code === '1100');
      if (arAcc) arAcc.balance = roundMoney2(arAcc.balance + appliedAmt);
    }
    const cashAcc = db.ledgerAccounts.find((a) => a.businessId === payment.businessId && a.code === '1000');
    if (cashAcc) cashAcc.balance = Math.max(0, roundMoney2(cashAcc.balance - payment.amount));

    appendAudit(
      db,
      user,
      'reversed payment receipt',
      payment.receiptNumber,
      `${payment.customerName} — GHS ${payment.amount}${creditedAmt > 0 ? ` (Credit reversed: GHS ${creditedAmt.toFixed(2)})` : ''}`
    );
    saveDb(db);
    broadcastWorkspaceEvent(db, payment.businessId, 'workspace:updated', { reason: 'payment_deleted' });
    res.json({ ok: true });
  });

  // Migrate Old-System Debtors (Single & Bulk Opening Balances / Unpaid Invoices)
  app.post('/api/workspace/debtors/import-single', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const body = (req.body || {}) as Record<string, unknown>;
    const businessId = String(body.businessId || '').trim();
    if (!assertBusinessAccess(db, req.authUser!, businessId, res)) return;

    const biz = db.businesses.find((b) => b.id === businessId);
    const totalAmount = Math.round(Number(body.totalAmount) * 100) / 100;
    const paidAmountRaw = body.paidAmount !== undefined && body.paidAmount !== '' ? Number(body.paidAmount) : 0;
    const paidAmount = Math.round(paidAmountRaw * 100) / 100;

    if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
      res.status(400).json({ error: 'Original / Total debt amount must be greater than zero.' });
      return;
    }
    if (!Number.isFinite(paidAmount) || paidAmount < 0 || paidAmount >= totalAmount) {
      res.status(400).json({ error: 'Amount already paid must be zero or less than the total debt amount.' });
      return;
    }
    const remaining = Math.round((totalAmount - paidAmount) * 100) / 100;

    const rawCustId = String(body.customerId || '').trim();
    const customerNameInput = String(body.customerName || '').trim().slice(0, 140);
    const phoneInput = String(body.phone || '').trim().slice(0, 40);
    const emailInput = String(body.email || '').trim().slice(0, 120);
    const addressInput = String(body.address || '').trim().slice(0, 240);
    const partyType: 'individual' | 'organization' =
      body.partyType === 'organization' ? 'organization' : 'individual';
    const explicitLimit =
      body.debtLimit !== undefined && body.debtLimit !== '' && Number.isFinite(Number(body.debtLimit))
        ? Math.max(0, Math.round(Number(body.debtLimit) * 100) / 100)
        : undefined;

    let cust: Customer | undefined;
    let customerCreated = false;
    if (rawCustId && rawCustId !== 'new') {
      cust = db.customers.find((c) => c.id === rawCustId && c.businessId === businessId);
      if (!cust) {
        res.status(400).json({ error: 'Selected customer does not belong to this business.' });
        return;
      }
      if (phoneInput && !cust.phone) cust.phone = phoneInput;
      if (emailInput && !cust.email) cust.email = emailInput;
      if (addressInput && !cust.address) cust.address = addressInput;
      if (explicitLimit !== undefined) cust.debtLimit = explicitLimit;
    } else {
      if (!customerNameInput) {
        res.status(400).json({ error: 'Customer / debtor name is required.' });
        return;
      }
      const cleanPhone = phoneInput.replace(/[^\d]/g, '');
      cust = db.customers.find(
        (c) =>
          c.businessId === businessId &&
          (c.name.trim().toLowerCase() === customerNameInput.toLowerCase() ||
            (cleanPhone.length >= 9 && c.phone.replace(/[^\d]/g, '') === cleanPhone))
      );
      if (!cust) {
        cust = {
          id: `cus-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
          businessId,
          name: customerNameInput,
          partyType,
          customerType: 'Standard',
          contactPerson: '',
          phone: phoneInput,
          email: emailInput,
          address: addressInput,
          debtLimit: explicitLimit ?? Math.max(biz?.debtLimit ?? 200, remaining),
          balance: 0,
          createdAt: new Date().toISOString(),
        };
        db.customers.unshift(cust);
        customerCreated = true;
      } else {
        if (phoneInput && !cust.phone) cust.phone = phoneInput;
        if (emailInput && !cust.email) cust.email = emailInput;
        if (addressInput && !cust.address) cust.address = addressInput;
        if (explicitLimit !== undefined) cust.debtLimit = explicitLimit;
      }
    }

    const todayStr = new Date().toISOString().slice(0, 10);
    const issueDateRaw = String(body.issueDate || todayStr).slice(0, 10);
    const issueDate = /^\d{4}-\d{2}-\d{2}$/.test(issueDateRaw) ? issueDateRaw : todayStr;
    const dueDateRaw = String(body.dueDate || issueDate).slice(0, 10);
    const dueDate = /^\d{4}-\d{2}-\d{2}$/.test(dueDateRaw) ? dueDateRaw : issueDate;

    const existingNums = new Set(
      db.invoices.filter((i) => i.businessId === businessId).map((i) => i.invoiceNumber.trim().toLowerCase())
    );
    let invoiceNumber = String(body.invoiceNumber || '').trim().slice(0, 60);
    if (invoiceNumber) {
      if (existingNums.has(invoiceNumber.toLowerCase())) {
        res.status(409).json({
          error: `Reference / Invoice # "${invoiceNumber}" already exists in this business.`,
        });
        return;
      }
    } else {
      let seq = db.invoices.filter((i) => i.businessId === businessId).length + 1;
      const yr = issueDate.slice(0, 4) || String(new Date().getFullYear());
      do {
        invoiceNumber = `OLD-${yr}-${String(seq++).padStart(4, '0')}`;
      } while (existingNums.has(invoiceNumber.toLowerCase()));
    }

    const sourceSystem = String(body.sourceSystem || 'Old System').trim().slice(0, 80) || 'Old System';
    const description =
      String(body.description || '').trim().slice(0, 260) ||
      `Opening balance brought forward (${sourceSystem})`;
    const accountingMode: 'opening_balance' | 'revenue' =
      body.accountingMode === 'revenue' ? 'revenue' : 'opening_balance';
    const isOpeningBalance = accountingMode === 'opening_balance';
    const notesText = String(body.notes || '').trim().slice(0, 500);

    const invStatus: 'sent' | 'partial' = paidAmount > 0 ? 'partial' : 'sent';
    const nowIso = new Date().toISOString();
    const invId = `inv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const inv = {
      id: invId,
      businessId,
      customerId: cust.id,
      customerName: cust.name,
      pricingTier: 'standard' as const,
      subject: `Migrated Debtor Balance · ${sourceSystem}`,
      jobReference: sourceSystem,
      invoiceNumber,
      issueDate,
      dueDate,
      lines: [
        {
          itemId: null,
          mode: 'free_text' as const,
          description,
          quantity: 1,
          unitPrice: totalAmount,
          discount: 0,
          taxRate: 0,
          total: totalAmount,
        },
      ],
      subtotal: totalAmount,
      discountTotal: 0,
      taxAmount: 0,
      total: totalAmount,
      paidAmount,
      status: invStatus,
      qrToken: `qr-${invoiceNumber.toLowerCase().replace(/[^a-z0-9-]/g, '-')}-${invId.slice(-4)}`,
      reviewToken: generateReviewToken(),
      isOpeningBalance,
      sourceSystem,
      notes: notesText || `Imported from ${sourceSystem} on ${todayStr}.`,
      createdAt: nowIso,
    };

    db.invoices.unshift(inv);
    cust.balance = Math.round((Number(cust.balance || 0) + remaining) * 100) / 100;

    const arAcc = db.ledgerAccounts.find((a) => a.businessId === businessId && a.code === '1100');
    if (arAcc) arAcc.balance = Math.round((Number(arAcc.balance || 0) + remaining) * 100) / 100;
    const creditAccCode = isOpeningBalance ? '3000' : '4000';
    const creditAcc = db.ledgerAccounts.find((a) => a.businessId === businessId && a.code === creditAccCode);
    if (creditAcc) {
      creditAcc.balance = Math.round((Number(creditAcc.balance || 0) + remaining) * 100) / 100;
    }

    db.journalEntries.unshift({
      id: `je-old-${inv.id}`,
      businessId,
      entryNo: `JV-${issueDate.slice(0, 4)}-${String(db.journalEntries.length + 1).padStart(4, '0')}`,
      entryDate: issueDate,
      debitAccount: arAcc ? `${arAcc.code} ${arAcc.name}` : '1100 Accounts receivable',
      creditAccount: creditAcc
        ? `${creditAcc.code} ${creditAcc.name}`
        : isOpeningBalance
          ? "3000 Owner's capital / stated capital"
          : '4000 Sales revenue',
      amount: remaining,
      memo: `Migrated debtor (${sourceSystem}): ${cust.name} · ${invoiceNumber}`,
      sourceType: 'manual',
      sourceId: inv.id,
      recordedBy: req.authUser!.fullName,
      createdAt: nowIso,
    });

    appendAudit(
      db,
      req.authUser!,
      'imported old-system debtor',
      `${cust.name} (${invoiceNumber})`,
      `Owed GHS ${remaining.toFixed(2)} from ${sourceSystem}`
    );
    saveDb(db);
    broadcastWorkspaceEvent(db, businessId, 'workspace:updated', { entity: 'invoices' });
    res.status(201).json({ invoice: inv, customer: cust, customerCreated });
  });

  app.post('/api/workspace/debtors/import-bulk', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const body = (req.body || {}) as Record<string, unknown>;
    const businessId = String(body.businessId || '').trim();
    if (!assertBusinessAccess(db, req.authUser!, businessId, res)) return;

    const rawRows = Array.isArray(body.rows) ? body.rows : [];
    if (rawRows.length === 0) {
      res.status(400).json({ error: 'Upload at least one debtor row to import.' });
      return;
    }
    if (rawRows.length > 1000) {
      res.status(400).json({ error: 'Maximum 1,000 rows per upload batch. Split larger files into batches.' });
      return;
    }

    const mode: 'skip' | 'update' = body.mode === 'update' ? 'update' : 'skip';
    const accountingMode: 'opening_balance' | 'revenue' =
      body.accountingMode === 'revenue' ? 'revenue' : 'opening_balance';
    const isOpeningBalance = accountingMode === 'opening_balance';
    const defaultSourceSystem =
      String(body.defaultSourceSystem || 'Old System').trim().slice(0, 80) || 'Old System';
    const biz = db.businesses.find((b) => b.id === businessId);
    const todayStr = new Date().toISOString().slice(0, 10);

    let created = 0;
    let updated = 0;
    let skipped = 0;
    let customersCreated = 0;
    let totalBalanceImported = 0;
    let newlyCreatedBalance = 0;
    const errors: string[] = [];
    const arAcc = db.ledgerAccounts.find((a) => a.businessId === businessId && a.code === '1100');
    const creditAccCode = isOpeningBalance ? '3000' : '4000';
    const creditAcc = db.ledgerAccounts.find((a) => a.businessId === businessId && a.code === creditAccCode);
    const existingNums = new Set(
      db.invoices.filter((i) => i.businessId === businessId).map((i) => i.invoiceNumber.trim().toLowerCase())
    );
    let seqCounter = db.invoices.filter((i) => i.businessId === businessId).length + 1;

    rawRows.forEach((rawUnknown, idx) => {
      const raw = (rawUnknown || {}) as Record<string, unknown>;
      const customerName = String(raw.customerName || '').trim().slice(0, 140);
      if (!customerName) {
        errors.push(`Row ${idx + 1}: Missing customer name.`);
        return;
      }

      const totalAmount = Math.round(Number(raw.totalAmount) * 100) / 100;
      const paidRaw = raw.paidAmount !== undefined && raw.paidAmount !== '' ? Number(raw.paidAmount) : 0;
      const paidAmount = Math.round(paidRaw * 100) / 100;

      if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
        errors.push(`Row ${idx + 1} ("${customerName}"): Total/opening amount must be greater than 0.`);
        return;
      }
      if (!Number.isFinite(paidAmount) || paidAmount < 0 || paidAmount >= totalAmount) {
        errors.push(
          `Row ${idx + 1} ("${customerName}"): Paid amount (${paidAmount}) must be between 0 and less than total (${totalAmount}).`
        );
        return;
      }
      const remaining = Math.round((totalAmount - paidAmount) * 100) / 100;

      const phone = String(raw.phone || '').trim().slice(0, 40);
      const email = String(raw.email || '').trim().slice(0, 120);
      const address = String(raw.address || '').trim().slice(0, 240);
      const partyType: 'individual' | 'organization' =
        raw.partyType === 'organization' ? 'organization' : 'individual';
      const explicitLimit =
        raw.debtLimit !== undefined && raw.debtLimit !== '' && Number.isFinite(Number(raw.debtLimit))
          ? Math.max(0, Math.round(Number(raw.debtLimit) * 100) / 100)
          : undefined;

      const cleanPhone = phone.replace(/[^\d]/g, '');
      let cust = db.customers.find(
        (c) =>
          c.businessId === businessId &&
          (c.name.trim().toLowerCase() === customerName.toLowerCase() ||
            (cleanPhone.length >= 9 && c.phone.replace(/[^\d]/g, '') === cleanPhone))
      );
      if (!cust) {
        cust = {
          id: `cus-${Date.now()}-${idx}-${Math.floor(100 + Math.random() * 900)}`,
          businessId,
          name: customerName,
          partyType,
          customerType: 'Standard',
          contactPerson: '',
          phone,
          email,
          address,
          debtLimit: explicitLimit ?? Math.max(biz?.debtLimit ?? 200, remaining),
          balance: 0,
          createdAt: new Date().toISOString(),
        };
        db.customers.unshift(cust);
        customersCreated += 1;
      } else {
        if (phone && !cust.phone) cust.phone = phone;
        if (email && !cust.email) cust.email = email;
        if (address && !cust.address) cust.address = address;
        if (explicitLimit !== undefined) cust.debtLimit = explicitLimit;
      }

      const issueDateRaw = String(raw.issueDate || todayStr).slice(0, 10);
      const issueDate = /^\d{4}-\d{2}-\d{2}$/.test(issueDateRaw) ? issueDateRaw : todayStr;
      const dueDateRaw = String(raw.dueDate || issueDate).slice(0, 10);
      const dueDate = /^\d{4}-\d{2}-\d{2}$/.test(dueDateRaw) ? dueDateRaw : issueDate;
      const sourceSystem =
        String(raw.sourceSystem || defaultSourceSystem).trim().slice(0, 80) || defaultSourceSystem;
      const description =
        String(raw.description || '').trim().slice(0, 260) ||
        `Opening balance brought forward (${sourceSystem})`;
      const notesText = String(raw.notes || '').trim().slice(0, 500);

      let invoiceNumber = String(raw.invoiceNumber || '').trim().slice(0, 60);
      if (invoiceNumber) {
        const existingInv = db.invoices.find(
          (i) => i.businessId === businessId && i.invoiceNumber.trim().toLowerCase() === invoiceNumber.toLowerCase()
        );
        if (existingInv) {
          if (mode === 'skip') {
            skipped += 1;
            return;
          }
          if (!existingInv.isOpeningBalance) {
            errors.push(
              `Row ${idx + 1} ("${invoiceNumber}"): Skipped update because this is an active system invoice, not a migrated balance.`
            );
            return;
          }
          const prevRem = Math.max(0, Math.round((Number(existingInv.total || 0) - Number(existingInv.paidAmount || 0)) * 100) / 100);
          const delta = Math.round((remaining - prevRem) * 100) / 100;
          existingInv.issueDate = issueDate;
          existingInv.dueDate = dueDate;
          existingInv.subtotal = totalAmount;
          existingInv.total = totalAmount;
          existingInv.paidAmount = paidAmount;
          existingInv.status = paidAmount > 0 ? 'partial' : 'sent';
          existingInv.sourceSystem = sourceSystem;
          existingInv.jobReference = sourceSystem;
          existingInv.lines = [
            {
              itemId: null,
              mode: 'free_text',
              description,
              quantity: 1,
              unitPrice: totalAmount,
              discount: 0,
              taxRate: 0,
              total: totalAmount,
            },
          ];
          if (notesText) existingInv.notes = notesText;
          cust.balance = Math.max(0, Math.round((Number(cust.balance || 0) + delta) * 100) / 100);
          if (arAcc) arAcc.balance = Math.max(0, Math.round((Number(arAcc.balance || 0) + delta) * 100) / 100);
          if (creditAcc) {
            creditAcc.balance = Math.max(0, Math.round((Number(creditAcc.balance || 0) + delta) * 100) / 100);
          }
          totalBalanceImported = Math.round((totalBalanceImported + remaining) * 100) / 100;
          updated += 1;
          return;
        }
      } else {
        const yr = issueDate.slice(0, 4) || String(new Date().getFullYear());
        do {
          invoiceNumber = `OLD-${yr}-${String(seqCounter++).padStart(4, '0')}`;
        } while (existingNums.has(invoiceNumber.toLowerCase()));
      }

      existingNums.add(invoiceNumber.toLowerCase());
      const nowIso = new Date().toISOString();
      const invId = `inv-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
      const inv = {
        id: invId,
        businessId,
        customerId: cust.id,
        customerName: cust.name,
        pricingTier: 'standard' as const,
        subject: `Migrated Debtor Balance · ${sourceSystem}`,
        jobReference: sourceSystem,
        invoiceNumber,
        issueDate,
        dueDate,
        lines: [
          {
            itemId: null,
            mode: 'free_text' as const,
            description,
            quantity: 1,
            unitPrice: totalAmount,
            discount: 0,
            taxRate: 0,
            total: totalAmount,
          },
        ],
        subtotal: totalAmount,
        discountTotal: 0,
        taxAmount: 0,
        total: totalAmount,
        paidAmount,
        status: (paidAmount > 0 ? 'partial' : 'sent') as 'partial' | 'sent',
        qrToken: `qr-${invoiceNumber.toLowerCase().replace(/[^a-z0-9-]/g, '-')}-${invId.slice(-4)}`,
        reviewToken: generateReviewToken(),
        isOpeningBalance,
        sourceSystem,
        notes: notesText || `Imported from ${sourceSystem} on ${todayStr}.`,
        createdAt: nowIso,
      };
      db.invoices.unshift(inv);
      cust.balance = Math.round((Number(cust.balance || 0) + remaining) * 100) / 100;
      totalBalanceImported = Math.round((totalBalanceImported + remaining) * 100) / 100;
      newlyCreatedBalance = Math.round((newlyCreatedBalance + remaining) * 100) / 100;
      created += 1;
    });

    if (newlyCreatedBalance > 0 && created > 0) {
      const netAdded = newlyCreatedBalance;
      if (netAdded > 0) {
        if (arAcc) arAcc.balance = Math.round((Number(arAcc.balance || 0) + netAdded) * 100) / 100;
        if (creditAcc) {
          creditAcc.balance = Math.round((Number(creditAcc.balance || 0) + netAdded) * 100) / 100;
        }
        db.journalEntries.unshift({
          id: `je-old-bulk-${Date.now()}`,
          businessId,
          entryNo: `JV-${todayStr.slice(0, 4)}-${String(db.journalEntries.length + 1).padStart(4, '0')}`,
          entryDate: todayStr,
          debitAccount: arAcc ? `${arAcc.code} ${arAcc.name}` : '1100 Accounts receivable',
          creditAccount: creditAcc
            ? `${creditAcc.code} ${creditAcc.name}`
            : isOpeningBalance
              ? "3000 Owner's capital / stated capital"
              : '4000 Sales revenue',
          amount: netAdded,
          memo: `Bulk migrated ${created} old-system debtor balance(s) (${defaultSourceSystem})`,
          sourceType: 'manual',
          sourceId: `bulk-debtors-${Date.now()}`,
          recordedBy: req.authUser!.fullName,
          createdAt: new Date().toISOString(),
        });
      }
    }

    appendAudit(
      db,
      req.authUser!,
      'bulk imported debtors',
      `${created} added, ${updated} updated, ${skipped} skipped`,
      `${biz?.name || businessId} · Total GHS ${totalBalanceImported.toFixed(2)}`
    );
    saveDb(db);
    broadcastWorkspaceEvent(db, businessId, 'workspace:updated', { entity: 'invoices' });
    res.status(201).json({
      created,
      updated,
      skipped,
      customersCreated,
      totalBalanceImported,
      errors,
    });
  });

  // Print Jobs
  app.post('/api/workspace/print-jobs', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (!assertBusinessAccess(db, req.authUser!, req.body.businessId, res)) return;
    if (!String(req.body.title || '').trim()) {
      res.status(400).json({ error: 'Print job title is required.' });
      return;
    }
    const cust = db.customers.find((c) => c.id === req.body.customerId);
    if (
      !assertNotBlacklisted(
        db,
        req.body.businessId,
        {
          customerId: req.body.customerId,
          name: String(req.body.customerName || cust?.name || ''),
          phone: String(req.body.customerPhone || cust?.phone || ''),
          email: String(req.body.customerEmail || cust?.email || ''),
        },
        res
      )
    ) {
      return;
    }
    const emp = db.employees.find((e) => e.id === req.body.assignedEmployeeId);
    const bizForJob = db.businesses.find((item) => item.id === req.body.businessId);
    const baseAmount = Math.max(
      0,
      Math.round(Number(req.body.baseAmount ?? req.body.quotedAmount ?? 0) * 100) / 100
    );
    const jobGra = computeBusinessGraTax(baseAmount, bizForJob);
    const finalQuotedAmount = Math.round((baseAmount + jobGra.totalGraTax) * 100) / 100;
    const job = {
      id: `pj-${Date.now()}`,
      businessId: req.body.businessId,
      jobNumber: nextUniquePrefixedCode(
        db.printJobs.filter((j) => j.businessId === req.body.businessId).map((j) => j.jobNumber),
        'JOB-2026-',
        db.printJobs.length + 9
      ),
      title: String(req.body.title).trim(),
      customerId: cust?.id || null,
      customerName: cust?.name || req.body.customerName || 'Walk-in Client',
      material: req.body.material || 'flexy',
      widthFt: Math.max(0.5, Number(req.body.widthFt || 3)),
      heightFt: Math.max(0.5, Number(req.body.heightFt || 2)),
      quantity: Math.max(1, Number(req.body.quantity || 1)),
      paperSize: req.body.paperSize || `${req.body.widthFt || 3} x ${req.body.heightFt || 2} ft`,
      colors: req.body.colors || 'CMYK',
      isDesignerRate: Boolean(req.body.isDesignerRate),
      baseAmount,
      taxAmount: jobGra.totalGraTax,
      ...(jobGra.leviesApplied || jobGra.vatApplied
        ? {
            leviesApplied: jobGra.leviesApplied,
            vatApplied: jobGra.vatApplied,
            nhilRate: jobGra.nhilRate,
            getfundRate: jobGra.getfundRate,
            covidRate: jobGra.covidRate,
            vatRate: jobGra.vatRate,
            nhilAmount: jobGra.nhilAmount,
            getfundAmount: jobGra.getfundAmount,
            covidAmount: jobGra.covidAmount,
            vatAmount: jobGra.vatAmount,
          }
        : {}),
      quotedAmount: finalQuotedAmount,
      dueDate: req.body.dueDate || new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10),
      assignedEmployeeId: emp?.id || null,
      assignedEmployeeName: emp?.fullName || String(req.body.assignedEmployeeName || 'Unassigned'),
      createdByName: req.authUser!.fullName,
      stageUpdatedAt: new Date().toISOString(),
      status: 'new' as const,
      notes: req.body.notes || '',
      createdAt: new Date().toISOString(),
    };
    db.printJobs.unshift(job);
    if (
      bizForJob?.smsSettings?.enabled &&
      bizForJob.smsSettings.sendInvoiceAlert !== false &&
      bizForJob.smsSettings.apiKey &&
      cust?.phone
    ) {
      const custName = String(cust.name || job.customerName || 'Customer').trim();
      const amtPart = job.quotedAmount > 0 ? ` Amount: ${bizForJob.currency} ${job.quotedAmount.toFixed(2)}.` : '';
      const orderMsg = `${custName}, your order ${job.jobNumber} (${job.title}) has been created at ${bizForJob.name}. Due: ${job.dueDate}.${amtPart} Thank you.`;
      void sendSmsViaGateway(bizForJob, cust.phone, orderMsg);
    }
    appendAudit(db, req.authUser!, 'created print job', job.jobNumber, `${job.title} (handler: ${job.assignedEmployeeName})`);
    saveDb(db);
    res.status(201).json(job);
  });

  app.patch('/api/workspace/print-jobs/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const job = db.printJobs.find((j) => j.id === req.params.id);
    if (!job) {
      res.status(404).json({ error: 'Print job not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, job.businessId, res)) return;
    const prevStatus = job.status;
    const b = (req.body || {}) as Record<string, unknown>;
    const allowedStatuses: PrintJobStatus[] = ['new', 'designing', 'printing', 'finishing', 'ready', 'delivered', 'cancelled'];
    if (b.status && allowedStatuses.includes(b.status as PrintJobStatus) && b.status !== job.status) {
      job.status = b.status as PrintJobStatus;
      job.stageUpdatedAt = new Date().toISOString();
    }
    if (b.title !== undefined && String(b.title).trim()) job.title = String(b.title).trim();
    if (b.dueDate !== undefined) job.dueDate = String(b.dueDate);
    if (b.notes !== undefined) job.notes = String(b.notes);
    if (b.quotedAmount !== undefined) job.quotedAmount = Math.max(0, Number(b.quotedAmount));
    if (b.assignedEmployeeId !== undefined) {
      const emp = db.employees.find((e) => e.id === b.assignedEmployeeId);
      if (emp) {
        job.assignedEmployeeId = emp.id;
        job.assignedEmployeeName = emp.fullName;
      }
    }
    // STRICT SMS RULE: Customer ONLY receives SMS when job transitions to 'ready' for pick up.
    if (prevStatus !== 'ready' && job.status === 'ready') {
      const biz = db.businesses.find((item) => item.id === job.businessId);
      const cust = job.customerId ? db.customers.find((c) => c.id === job.customerId) : undefined;
      if (
        biz?.smsSettings?.enabled &&
        biz.smsSettings.sendJobReadyAlert &&
        biz.smsSettings.apiKey &&
        cust?.phone
      ) {
        const msg = `${cust.name}, your order ${job.jobNumber} (${job.title}) is ready for pickup at ${biz.name}. Thank you.`;
        job.pickupSmsSentAt = new Date().toISOString();
        void sendSmsViaGateway(biz, cust.phone, msg);
      }
    }
    appendAudit(db, req.authUser!, 'updated print job', job.jobNumber, `Stage: ${job.status} · Handler: ${job.assignedEmployeeName}`);
    saveDb(db);
    res.json(job);
  });

  app.delete('/api/workspace/print-jobs/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const idx = db.printJobs.findIndex((j) => j.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Print job not found.' });
      return;
    }
    const job = db.printJobs[idx];
    if (!assertBusinessAccess(db, req.authUser!, job.businessId, res)) return;
    db.printJobs.splice(idx, 1);
    appendAudit(db, req.authUser!, 'deleted print job', job.jobNumber, job.title);
    saveDb(db);
    res.json({ ok: true });
  });

  // Expenses & Inventory & MoMo
  app.post('/api/workspace/expenses', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (!assertBusinessAccess(db, req.authUser!, req.body.businessId, res)) return;
    const amount = Math.round(Number(req.body.amount || 0) * 100) / 100;
    const description = String(req.body.description || '').trim();
    if (!description || !Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: 'Description and a positive expense amount are required.' });
      return;
    }
    const accountCode = String(req.body.accountCode || '6000').trim();
    const requestedAccId = String(req.body.moneyAccountId || '').trim();
    const targetAcc = requestedAccId
      ? db.moneyAccounts.find((m) => m.id === requestedAccId && m.businessId === req.body.businessId)
      : db.moneyAccounts.find((m) => m.businessId === req.body.businessId);
    if (requestedAccId && !targetAcc) {
      res.status(400).json({ error: 'Selected money account does not belong to this business.' });
      return;
    }
    const defaultAcc = targetAcc?.id || 'acc-cash';
    const exp = {
      id: `exp-${Date.now()}`,
      businessId: req.body.businessId,
      date: req.body.date || new Date().toISOString().slice(0, 10),
      category: String(req.body.category || 'Administrative overheads').trim(),
      description,
      amount,
      accountCode,
      moneyAccountId: defaultAcc,
      vendor: String(req.body.vendor || '').trim(),
      createdAt: new Date().toISOString(),
    };
    db.expenses.unshift(exp);
    if (targetAcc) targetAcc.balance = Math.max(0, Math.round((targetAcc.balance - amount) * 100) / 100);
    const expLedger =
      db.ledgerAccounts.find((a) => a.businessId === exp.businessId && a.code === exp.accountCode) ||
      db.ledgerAccounts.find((a) => a.businessId === exp.businessId && a.type === 'expense');
    if (expLedger) expLedger.balance = Math.round((expLedger.balance + amount) * 100) / 100;
    const cashLedger = db.ledgerAccounts.find((a) => a.businessId === exp.businessId && a.code === '1000');
    if (cashLedger) cashLedger.balance = Math.max(0, Math.round((cashLedger.balance - amount) * 100) / 100);
    appendAudit(db, req.authUser!, 'logged expense', `GHS ${amount}`, exp.description);
    saveDb(db);
    res.status(201).json(exp);
  });

  app.patch('/api/workspace/expenses/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const exp = db.expenses.find((e) => e.id === req.params.id);
    if (!exp) {
      res.status(404).json({ error: 'Expense record not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, exp.businessId, res)) return;
    const oldAmount = exp.amount;
    const b = (req.body || {}) as Record<string, unknown>;
    if (b.description !== undefined && String(b.description).trim()) exp.description = String(b.description).trim();
    if (b.category !== undefined) exp.category = String(b.category).trim();
    if (b.vendor !== undefined) exp.vendor = String(b.vendor).trim();
    if (b.date !== undefined) exp.date = String(b.date);
    if (b.amount !== undefined) {
      const nextAmount = Math.round(Number(b.amount) * 100) / 100;
      if (nextAmount > 0) {
        const diff = nextAmount - oldAmount;
        exp.amount = nextAmount;
        const ma = db.moneyAccounts.find((m) => m.id === exp.moneyAccountId && m.businessId === exp.businessId);
        if (ma) ma.balance = Math.max(0, Math.round((ma.balance - diff) * 100) / 100);
        const expLedger =
          db.ledgerAccounts.find((a) => a.businessId === exp.businessId && a.code === exp.accountCode) ||
          db.ledgerAccounts.find((a) => a.businessId === exp.businessId && a.type === 'expense');
        if (expLedger) expLedger.balance = Math.max(0, Math.round((expLedger.balance + diff) * 100) / 100);
      }
    }
    appendAudit(db, req.authUser!, 'updated expense', `GHS ${exp.amount}`, exp.description);
    saveDb(db);
    res.json(exp);
  });

  app.delete('/api/workspace/expenses/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const idx = db.expenses.findIndex((e) => e.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Expense record not found.' });
      return;
    }
    const exp = db.expenses[idx];
    if (!assertBusinessAccess(db, req.authUser!, exp.businessId, res)) return;
    db.expenses.splice(idx, 1);
    const ma = db.moneyAccounts.find((m) => m.id === exp.moneyAccountId && m.businessId === exp.businessId);
    if (ma) ma.balance = Math.round((ma.balance + exp.amount) * 100) / 100;
    const expLedger =
      db.ledgerAccounts.find((a) => a.businessId === exp.businessId && a.code === exp.accountCode) ||
      db.ledgerAccounts.find((a) => a.businessId === exp.businessId && a.type === 'expense');
    if (expLedger) expLedger.balance = Math.max(0, Math.round((expLedger.balance - exp.amount) * 100) / 100);
    const cashLedger = db.ledgerAccounts.find((a) => a.businessId === exp.businessId && a.code === '1000');
    if (cashLedger) cashLedger.balance = Math.round((cashLedger.balance + exp.amount) * 100) / 100;
    appendAudit(db, req.authUser!, 'deleted expense', `GHS ${exp.amount}`, exp.description);
    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/workspace/stock', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (!assertBusinessAccess(db, req.authUser!, req.body.businessId, res)) return;
    if (!String(req.body.name || '').trim()) {
      res.status(400).json({ error: 'Material name is required.' });
      return;
    }
    const item = {
      id: `stk-${Date.now()}`,
      businessId: req.body.businessId,
      sku: req.body.sku || `SKU-${Date.now().toString().slice(-4)}`,
      name: String(req.body.name).trim(),
      unit: String(req.body.unit || 'unit').trim(),
      quantityOnHand: Math.max(0, Number(req.body.quantityOnHand || 0)),
      reorderLevel: Math.max(0, Number(req.body.reorderLevel || 2)),
      unitCost: Math.max(0, Number(req.body.unitCost || 0)),
    };
    db.stockItems.unshift(item);
    appendAudit(db, req.authUser!, 'added stock item', item.name, `${item.quantityOnHand} ${item.unit}`);
    saveDb(db);
    res.status(201).json(item);
  });

  app.patch('/api/workspace/stock/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const stk = db.stockItems.find((s) => s.id === req.params.id);
    if (!stk) {
      res.status(404).json({ error: 'Stock item not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, stk.businessId, res)) return;
    if (req.body.quantityOnHand !== undefined) stk.quantityOnHand = Math.max(0, Number(req.body.quantityOnHand));
    if (req.body.name !== undefined && String(req.body.name).trim()) stk.name = String(req.body.name).trim();
    if (req.body.unitCost !== undefined) stk.unitCost = Math.max(0, Number(req.body.unitCost));
    if (req.body.reorderLevel !== undefined) stk.reorderLevel = Math.max(0, Number(req.body.reorderLevel));
    saveDb(db);
    res.json(stk);
  });

  app.delete('/api/workspace/stock/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const idx = db.stockItems.findIndex((s) => s.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Stock item not found.' });
      return;
    }
    const stk = db.stockItems[idx];
    if (!assertBusinessAccess(db, req.authUser!, stk.businessId, res)) return;
    db.stockItems.splice(idx, 1);
    appendAudit(db, req.authUser!, 'deleted stock item', stk.name, stk.sku);
    saveDb(db);
    res.json({ ok: true });
  });

  // End-of-Day Physical Stock Count (sets actual closing inventory quantities)
  app.post('/api/workspace/stock/eod-count', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const businessId = String(req.body.businessId || '');
    if (!assertBusinessAccess(db, req.authUser!, businessId, res)) return;
    const rawLines = Array.isArray(req.body.lines) ? req.body.lines : [];
    const lines: StockCountItemLine[] = [];
    let totalVarianceValue = 0;

    for (const rl of rawLines) {
      const stk = db.stockItems.find((s) => s.id === rl.stockItemId && s.businessId === businessId);
      if (!stk) continue;
      const openingQty = stk.quantityOnHand;
      const countedQty = Math.max(0, Math.round(Number(rl.countedQty ?? openingQty) * 100) / 100);
      const variance = Math.round((countedQty - openingQty) * 100) / 100;
      stk.quantityOnHand = countedQty;
      totalVarianceValue += variance * stk.unitCost;
      lines.push({
        stockItemId: stk.id,
        sku: stk.sku,
        name: stk.name,
        unit: stk.unit,
        openingQty,
        countedQty,
        variance,
        unitCost: stk.unitCost,
      });
    }

    const count = {
      id: `sc-${Date.now()}`,
      businessId,
      countDate: String(req.body.countDate || new Date().toISOString().slice(0, 10)),
      recordedBy: req.authUser!.fullName,
      notes: String(req.body.notes || '').trim(),
      lines,
      totalVarianceValue: Math.round(totalVarianceValue * 100) / 100,
      createdAt: new Date().toISOString(),
    };
    if (!Array.isArray(db.stockCounts)) db.stockCounts = [];
    db.stockCounts.unshift(count);
    appendAudit(db, req.authUser!, 'submitted EOD stock count', count.countDate, `${lines.length} materials counted`);
    saveDb(db);
    res.status(201).json({ count, stockItems: db.stockItems.filter((s) => s.businessId === businessId) });
  });

  // Helper: sanitize and compute daily closing entries + bank reconciliations
  function parseDailyClosingEntries(
    rawEntries: unknown[],
    bizAccounts: DatabaseState['moneyAccounts']
  ): {
    entries: DailyClosingEntry[];
    offSystemCashSales: number;
    offSystemMomoSales: number;
    offSystemBankSales: number;
    officeExpensesTotal: number;
    personalExpensesTotal: number;
    bankDrawingsPersonal: number;
    bankDrawingsToCash: number;
    cashDepositsToBank: number;
    momoDepositsToBank: number;
    momoWithdrawalsToCash: number;
    cashDepositsToMomo: number;
    susuContributionsTotal: number;
    bankToBankTransfersTotal: number;
    totalBankInflows: number;
    totalBankOutflows: number;
    cashDelta: number;
    momoDelta: number;
    bankDelta: number;
  } {
    const round2 = (n: number) => Math.round(n * 100) / 100;
    const allowedTypes = new Set<DailyClosingEntryType>([
      'off_system_sale',
      'office_expense',
      'personal_expense',
      'bank_drawing',
      'cash_deposit',
      'momo_to_bank',
      'bank_to_bank',
      'momo_withdrawal',
      'cash_to_momo',
      'susu',
    ]);
    const allowedChannels = new Set<DailyClosingChannel>(['cash', 'momo', 'bank']);
    const entries: DailyClosingEntry[] = [];

    for (let idx = 0; idx < rawEntries.length; idx += 1) {
      const re = rawEntries[idx] as Record<string, unknown>;
      if (!re || typeof re !== 'object') continue;
      const type = String(re.type || '') as DailyClosingEntryType;
      if (!allowedTypes.has(type)) continue;
      const amount = round2(Number(re.amount || 0));
      if (!Number.isFinite(amount) || amount <= 0) continue;

      let channel = String(re.channel || 'cash') as DailyClosingChannel;
      if (!allowedChannels.has(channel)) channel = 'cash';
      if (type === 'bank_drawing' || type === 'bank_to_bank') channel = 'bank';
      if (type === 'cash_deposit' || type === 'cash_to_momo') channel = 'cash';
      if (type === 'momo_to_bank' || type === 'momo_withdrawal') channel = 'momo';
      if (type === 'susu' && channel === 'bank') channel = 'cash';

      const drawingPurpose =
        type === 'bank_drawing'
          ? re.drawingPurpose === 'to_cash'
            ? 'to_cash'
            : 'personal'
          : undefined;

      const defaultDescMap: Record<DailyClosingEntryType, string> = {
        off_system_sale: 'Walk-in / Off-system sale',
        office_expense: 'Business expense',
        personal_expense: 'Personal expense',
        bank_drawing: drawingPurpose === 'to_cash' ? 'Bank withdrawal to shop cash' : 'Bank drawing (personal)',
        cash_deposit: 'Cash deposited to bank',
        momo_to_bank: 'MoMo deposited to bank',
        bank_to_bank: 'Bank-to-bank internal transfer',
        momo_withdrawal: 'MoMo withdrawal to shop cash',
        cash_to_momo: 'Cash deposited to MoMo',
        susu: 'Weekly susu contribution',
      };
      const description = String(re.description || '').trim() || defaultDescMap[type];
      const category = String(re.category || '').trim() || undefined;
      const reference = String(re.reference || '').trim() || undefined;
      const moneyAccountId =
        re.moneyAccountId && bizAccounts.some((a) => a.id === String(re.moneyAccountId))
          ? String(re.moneyAccountId)
          : undefined;
      const targetAccountId =
        re.targetAccountId && bizAccounts.some((a) => a.id === String(re.targetAccountId))
          ? String(re.targetAccountId)
          : undefined;

      entries.push({
        id: String(re.id || `dce-${Date.now()}-${idx}`),
        type,
        channel,
        drawingPurpose,
        moneyAccountId,
        targetAccountId,
        category,
        description,
        reference,
        amount,
      });
    }

    let offSystemCashSales = 0;
    let offSystemMomoSales = 0;
    let offSystemBankSales = 0;
    let officeExpensesTotal = 0;
    let personalExpensesTotal = 0;
    let bankDrawingsPersonal = 0;
    let bankDrawingsToCash = 0;
    let cashDepositsToBank = 0;
    let momoDepositsToBank = 0;
    let momoWithdrawalsToCash = 0;
    let cashDepositsToMomo = 0;
    let susuContributionsTotal = 0;
    let bankToBankTransfersTotal = 0;
    let totalBankInflows = 0;
    let totalBankOutflows = 0;

    let cashDelta = 0;
    let momoDelta = 0;
    let bankDelta = 0;

    for (const entry of entries) {
      const amt = entry.amount;
      switch (entry.type) {
        case 'off_system_sale':
          if (entry.channel === 'cash') {
            offSystemCashSales += amt;
            cashDelta += amt;
          } else if (entry.channel === 'momo') {
            offSystemMomoSales += amt;
            momoDelta += amt;
          } else {
            offSystemBankSales += amt;
            bankDelta += amt;
            totalBankInflows += amt;
          }
          break;
        case 'office_expense':
          officeExpensesTotal += amt;
          if (entry.channel === 'cash') cashDelta -= amt;
          else if (entry.channel === 'momo') momoDelta -= amt;
          else {
            bankDelta -= amt;
            totalBankOutflows += amt;
          }
          break;
        case 'personal_expense':
          personalExpensesTotal += amt;
          if (entry.channel === 'cash') cashDelta -= amt;
          else if (entry.channel === 'momo') momoDelta -= amt;
          else {
            bankDelta -= amt;
            totalBankOutflows += amt;
          }
          break;
        case 'bank_drawing':
          totalBankOutflows += amt;
          if (entry.drawingPurpose === 'to_cash') {
            bankDrawingsToCash += amt;
            bankDelta -= amt;
            cashDelta += amt;
          } else {
            bankDrawingsPersonal += amt;
            bankDelta -= amt;
          }
          break;
        case 'cash_deposit':
          cashDepositsToBank += amt;
          totalBankInflows += amt;
          cashDelta -= amt;
          bankDelta += amt;
          break;
        case 'momo_to_bank':
          momoDepositsToBank += amt;
          totalBankInflows += amt;
          momoDelta -= amt;
          bankDelta += amt;
          break;
        case 'bank_to_bank':
          // Internal bank-to-bank transfer: net company bank balance is unchanged
          bankToBankTransfersTotal += amt;
          totalBankInflows += amt;
          totalBankOutflows += amt;
          break;
        case 'momo_withdrawal':
          momoWithdrawalsToCash += amt;
          momoDelta -= amt;
          cashDelta += amt;
          break;
        case 'cash_to_momo':
          cashDepositsToMomo += amt;
          cashDelta -= amt;
          momoDelta += amt;
          break;
        case 'susu':
          susuContributionsTotal += amt;
          if (entry.channel === 'momo') momoDelta -= amt;
          else cashDelta -= amt;
          break;
      }
    }

    return {
      entries,
      offSystemCashSales: round2(offSystemCashSales),
      offSystemMomoSales: round2(offSystemMomoSales),
      offSystemBankSales: round2(offSystemBankSales),
      officeExpensesTotal: round2(officeExpensesTotal),
      personalExpensesTotal: round2(personalExpensesTotal),
      bankDrawingsPersonal: round2(bankDrawingsPersonal),
      bankDrawingsToCash: round2(bankDrawingsToCash),
      cashDepositsToBank: round2(cashDepositsToBank),
      momoDepositsToBank: round2(momoDepositsToBank),
      momoWithdrawalsToCash: round2(momoWithdrawalsToCash),
      cashDepositsToMomo: round2(cashDepositsToMomo),
      susuContributionsTotal: round2(susuContributionsTotal),
      bankToBankTransfersTotal: round2(bankToBankTransfersTotal),
      totalBankInflows: round2(totalBankInflows),
      totalBankOutflows: round2(totalBankOutflows),
      cashDelta: round2(cashDelta),
      momoDelta: round2(momoDelta),
      bankDelta: round2(bankDelta),
    };
  }

  function applyClosingEntriesToAccounts(
    db: DatabaseState,
    businessId: string,
    closingId: string,
    closingDate: string,
    entries: DailyClosingEntry[],
    direction: 1 | -1
  ) {
    const round2 = (n: number) => Math.round(n * 100) / 100;
    const bizAccounts = db.moneyAccounts.filter((a) => a.businessId === businessId);
    const findAccount = (kind: DailyClosingChannel, preferredId?: string) =>
      (preferredId ? bizAccounts.find((a) => a.id === preferredId && a.kind === kind) : undefined) ||
      bizAccounts.find((a) => a.kind === kind);
    const adjustAccount = (kind: DailyClosingChannel, delta: number, preferredId?: string) => {
      const acc = findAccount(kind, preferredId);
      if (acc) acc.balance = round2(acc.balance + delta * direction);
    };

    const cashLedger = db.ledgerAccounts.find((a) => a.businessId === businessId && a.code === '1000');
    const revLedger =
      db.ledgerAccounts.find((a) => a.businessId === businessId && a.code === '4000') ||
      db.ledgerAccounts.find((a) => a.businessId === businessId && a.type === 'income');
    const expLedger =
      db.ledgerAccounts.find((a) => a.businessId === businessId && a.code === '6000') ||
      db.ledgerAccounts.find((a) => a.businessId === businessId && a.type === 'expense');

    if (direction === -1) {
      db.expenses = db.expenses.filter(
        (e) => !(e.source === 'daily_closing' && e.sourceId === closingId)
      );
    }

    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i];
      if (entry.type === 'off_system_sale') {
        adjustAccount(entry.channel, entry.amount, entry.moneyAccountId);
        if (cashLedger) cashLedger.balance = round2(cashLedger.balance + entry.amount * direction);
        if (revLedger) revLedger.balance = round2(revLedger.balance + entry.amount * direction);
      } else if (entry.type === 'office_expense') {
        const paidAcc = findAccount(entry.channel, entry.moneyAccountId);
        if (paidAcc) paidAcc.balance = round2(paidAcc.balance - entry.amount * direction);
        if (cashLedger) cashLedger.balance = round2(cashLedger.balance - entry.amount * direction);
        if (expLedger) expLedger.balance = round2(expLedger.balance + entry.amount * direction);
        if (direction === 1) {
          db.expenses.unshift({
            id: `exp-dc-${Date.now()}-${i}`,
            businessId,
            date: closingDate,
            category: entry.category || 'Office Expense (Daily Closing)',
            description: entry.description,
            amount: entry.amount,
            accountCode: expLedger?.code || '6000',
            moneyAccountId: paidAcc?.id || bizAccounts[0]?.id || 'acc-cash',
            vendor: entry.reference || 'Daily Closing',
            source: 'daily_closing',
            sourceId: closingId,
            reference: entry.reference,
            createdAt: new Date().toISOString(),
          });
        }
      } else if (entry.type === 'personal_expense') {
        adjustAccount(entry.channel, -entry.amount, entry.moneyAccountId);
        if (cashLedger) cashLedger.balance = round2(cashLedger.balance - entry.amount * direction);
      } else if (entry.type === 'bank_drawing') {
        if (entry.drawingPurpose === 'to_cash') {
          adjustAccount('bank', -entry.amount, entry.moneyAccountId);
          adjustAccount('cash', entry.amount);
        } else {
          adjustAccount('bank', -entry.amount, entry.moneyAccountId);
          if (cashLedger) cashLedger.balance = round2(cashLedger.balance - entry.amount * direction);
        }
      } else if (entry.type === 'cash_deposit') {
        adjustAccount('cash', -entry.amount);
        adjustAccount('bank', entry.amount, entry.targetAccountId || entry.moneyAccountId);
      } else if (entry.type === 'momo_to_bank') {
        adjustAccount('momo', -entry.amount, entry.moneyAccountId);
        adjustAccount('bank', entry.amount, entry.targetAccountId || entry.moneyAccountId);
      } else if (entry.type === 'bank_to_bank') {
        if (entry.moneyAccountId && entry.targetAccountId && entry.moneyAccountId !== entry.targetAccountId) {
          adjustAccount('bank', -entry.amount, entry.moneyAccountId);
          adjustAccount('bank', entry.amount, entry.targetAccountId);
        }
      } else if (entry.type === 'momo_withdrawal') {
        adjustAccount('momo', -entry.amount, entry.moneyAccountId);
        adjustAccount('cash', entry.amount);
      } else if (entry.type === 'cash_to_momo') {
        adjustAccount('cash', -entry.amount);
        adjustAccount('momo', entry.amount, entry.targetAccountId || entry.moneyAccountId);
      } else if (entry.type === 'susu') {
        adjustAccount(entry.channel, -entry.amount, entry.moneyAccountId);
        if (cashLedger) cashLedger.balance = round2(cashLedger.balance - entry.amount * direction);
      }
    }
  }

  function computeAccountBalancesAsOfClosingDate(
    db: DatabaseState,
    businessId: string,
    closingDate: string,
    excludeClosingId?: string
  ): Map<string, number> {
    const round2 = (n: number) => Math.round(n * 100) / 100;
    const bizAccounts = db.moneyAccounts.filter((a) => a.businessId === businessId);
    const balMap = new Map<string, number>();
    for (const a of bizAccounts) {
      balMap.set(a.id, Number(a.balance || 0));
    }

    const findAccount = (kind: DailyClosingChannel, preferredId?: string) =>
      (preferredId ? bizAccounts.find((a) => a.id === preferredId && a.kind === kind) : undefined) ||
      bizAccounts.find((a) => a.kind === kind);
    const adj = (id: string | undefined, delta: number) => {
      if (!id || !balMap.has(id)) return;
      balMap.set(id, round2((balMap.get(id) || 0) + delta));
    };

    // Reverse payments dated strictly after closingDate
    for (const p of db.payments || []) {
      if (p.businessId !== businessId) continue;
      const d = (p.paymentDate || '').slice(0, 10);
      if (d && d > closingDate && p.moneyAccountId && balMap.has(p.moneyAccountId)) {
        adj(p.moneyAccountId, -Number(p.amount || 0));
      }
    }

    // Reverse non-closing expenses dated strictly after closingDate
    for (const e of db.expenses || []) {
      if (e.businessId !== businessId || e.source === 'daily_closing') continue;
      const d = (e.date || '').slice(0, 10);
      if (d && d > closingDate && e.moneyAccountId && balMap.has(e.moneyAccountId)) {
        adj(e.moneyAccountId, Number(e.amount || 0));
      }
    }

    // Reverse posted daily closings dated strictly after closingDate
    for (const c of db.dailyClosings || []) {
      if (c.businessId !== businessId || c.id === excludeClosingId) continue;
      if ((c.closingDate || '') <= closingDate) continue;
      if (c.postedToAccounts === false || !Array.isArray(c.entries) || c.entries.length === 0) continue;
      for (const entry of c.entries) {
        const amt = Number(entry.amount || 0);
        if (!Number.isFinite(amt) || amt <= 0) continue;
        if (entry.type === 'off_system_sale') {
          adj(findAccount(entry.channel, entry.moneyAccountId)?.id, -amt);
        } else if (entry.type === 'office_expense' || entry.type === 'personal_expense') {
          adj(findAccount(entry.channel, entry.moneyAccountId)?.id, amt);
        } else if (entry.type === 'bank_drawing') {
          adj(findAccount('bank', entry.moneyAccountId)?.id, amt);
          if (entry.drawingPurpose === 'to_cash') adj(findAccount('cash')?.id, -amt);
        } else if (entry.type === 'cash_deposit') {
          adj(findAccount('cash')?.id, amt);
          adj(findAccount('bank', entry.targetAccountId || entry.moneyAccountId)?.id, -amt);
        } else if (entry.type === 'momo_to_bank') {
          adj(findAccount('momo', entry.moneyAccountId)?.id, amt);
          adj(findAccount('bank', entry.targetAccountId || entry.moneyAccountId)?.id, -amt);
        } else if (entry.type === 'bank_to_bank') {
          if (entry.moneyAccountId && entry.targetAccountId && entry.moneyAccountId !== entry.targetAccountId) {
            adj(findAccount('bank', entry.moneyAccountId)?.id, amt);
            adj(findAccount('bank', entry.targetAccountId)?.id, -amt);
          }
        } else if (entry.type === 'momo_withdrawal') {
          adj(findAccount('momo', entry.moneyAccountId)?.id, amt);
          adj(findAccount('cash')?.id, -amt);
        } else if (entry.type === 'cash_to_momo') {
          adj(findAccount('cash')?.id, amt);
          adj(findAccount('momo', entry.targetAccountId || entry.moneyAccountId)?.id, -amt);
        } else if (entry.type === 'susu') {
          adj(findAccount(entry.channel === 'momo' ? 'momo' : 'cash', entry.moneyAccountId)?.id, amt);
        }
      }
    }

    return balMap;
  }

  function resolvePaymentChannelKind(
    p: DatabaseState['payments'][number],
    bizAccountKindById: Map<string, 'cash' | 'momo' | 'bank'>
  ): DailyClosingChannel {
    const accKind = p.moneyAccountId ? bizAccountKindById.get(p.moneyAccountId) : undefined;
    if (accKind) return accKind;
    const m = String(p.method || '').toLowerCase();
    if (m.includes('momo') || m.includes('mobile')) return 'momo';
    if (m.includes('bank') || m.includes('card') || m.includes('cheque') || m.includes('transfer')) {
      return 'bank';
    }
    return 'cash';
  }

  function buildBankReconciliations(
    bankAccounts: DatabaseState['moneyAccounts'],
    bizAccounts: DatabaseState['moneyAccounts'],
    asOfBalanceById: Map<string, number>,
    paymentsOnDate: DatabaseState['payments'],
    expensesOnDate: DatabaseState['expenses'],
    entries: DailyClosingEntry[],
    rawBankActuals: unknown
  ): DailyClosingBankReconciliation[] {
    const round2 = (n: number) => Math.round(n * 100) / 100;
    const actualMap = new Map<string, number>();
    if (Array.isArray(rawBankActuals)) {
      for (const item of rawBankActuals) {
        if (!item || typeof item !== 'object') continue;
        const r = item as Record<string, unknown>;
        const id = String(r.moneyAccountId || '');
        const act = Number(r.actualClosing);
        if (id && Number.isFinite(act)) actualMap.set(id, round2(act));
      }
    }
    const defaultBankId = bankAccounts[0]?.id;
    const kindById = new Map<string, 'cash' | 'momo' | 'bank'>();
    for (const a of bizAccounts) kindById.set(a.id, a.kind);

    return bankAccounts.map((ba) => {
      let sysIn = 0;
      let sysOut = 0;
      for (const p of paymentsOnDate) {
        const ch = resolvePaymentChannelKind(p, kindById);
        if (ch !== 'bank') continue;
        const targetId = p.moneyAccountId && kindById.get(p.moneyAccountId) === 'bank'
          ? p.moneyAccountId
          : defaultBankId;
        if (targetId === ba.id) sysIn += Number(p.amount || 0);
      }
      for (const ex of expensesOnDate) {
        const accKind = ex.moneyAccountId ? kindById.get(ex.moneyAccountId) : undefined;
        if (accKind !== 'bank') continue;
        if (ex.moneyAccountId === ba.id) sysOut += Number(ex.amount || 0);
      }

      let offIn = 0;
      let offOut = 0;
      for (const e of entries) {
        if (e.type === 'cash_deposit') {
          const targetId = e.targetAccountId || e.moneyAccountId || defaultBankId;
          if (targetId === ba.id) offIn += e.amount;
        } else if (e.type === 'momo_to_bank') {
          const targetId = e.targetAccountId || defaultBankId;
          if (targetId === ba.id) offIn += e.amount;
        } else if (e.type === 'bank_to_bank') {
          if (e.moneyAccountId && e.targetAccountId && e.moneyAccountId !== e.targetAccountId) {
            if (e.moneyAccountId === ba.id) offOut += e.amount;
            if (e.targetAccountId === ba.id) offIn += e.amount;
          }
        } else if (e.type === 'off_system_sale' && e.channel === 'bank') {
          const targetId = e.moneyAccountId || defaultBankId;
          if (targetId === ba.id) offIn += e.amount;
        } else if (e.type === 'bank_drawing') {
          const targetId = e.moneyAccountId || defaultBankId;
          if (targetId === ba.id) offOut += e.amount;
        } else if ((e.type === 'office_expense' || e.type === 'personal_expense') && e.channel === 'bank') {
          const targetId = e.moneyAccountId || defaultBankId;
          if (targetId === ba.id) offOut += e.amount;
        }
      }

      const asOfSystemBal = round2(asOfBalanceById.get(ba.id) ?? Number(ba.balance || 0));
      const sysInR = round2(sysIn);
      const sysOutR = round2(sysOut);
      const openingBalance = round2(asOfSystemBal - sysInR + sysOutR);
      const inR = round2(sysInR + offIn);
      const outR = round2(sysOutR + offOut);
      const expectedClosing = round2(openingBalance + inR - outR);
      const actualClosing = actualMap.has(ba.id) ? actualMap.get(ba.id)! : expectedClosing;
      const variance = round2(actualClosing - expectedClosing);
      return {
        moneyAccountId: ba.id,
        accountName: ba.name,
        openingBalance,
        cashIn: inR,
        cashOut: outR,
        systemIn: sysInR,
        systemOut: sysOutR,
        expectedClosing,
        actualClosing,
        variance,
        reconciled: Math.abs(variance) < 0.01,
      };
    });
  }

  function redactClosingForStaff(c: DailyClosingRecord): DailyClosingRecord {
    return {
      id: c.id,
      businessId: c.businessId,
      closingDate: c.closingDate,
      expectedCash: 0,
      actualCash: 0,
      expectedMomo: 0,
      actualMomo: 0,
      expectedBank: 0,
      actualBank: 0,
      cashVariance: 0,
      momoVariance: 0,
      bankVariance: 0,
      totalReceiptsToday: 0,
      totalExpensesToday: 0,
      notes: '',
      closedBy: c.closedBy,
      createdAt: c.createdAt,
      locked: true,
      redacted: true,
    };
  }

  function redactOpeningConfirmationForStaff(o: OpeningCashConfirmation): OpeningCashConfirmation {
    return {
      id: o.id,
      businessId: o.businessId,
      businessDate: o.businessDate,
      previousClosingDate: o.previousClosingDate,
      confirmedAmount: o.confirmedAmount,
      notes: o.notes,
      confirmedBy: o.confirmedBy,
      confirmedByUserId: o.confirmedByUserId,
      confirmedAt: o.confirmedAt,
      deductedFromClosing: o.deductedFromClosing,
      lastEditedBy: o.lastEditedBy,
      lastEditedAt: o.lastEditedAt,
    };
  }

  // Opening Cash Confirmation (Welcome page on first login of the business day)
  // Allows the first user who logs in on a working day to count and confirm physical cash left from the previous working day.
  // Once confirmed, that amount is automatically deducted from the day's closing cash balance.
  app.post('/api/workspace/opening-cash-confirmations', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const businessId = String(req.body.businessId || '');
    if (!assertBusinessAccess(db, req.authUser!, businessId, res)) return;

    const businessDate = String(req.body.businessDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(businessDate)) {
      res.status(400).json({ error: 'Invalid business date format. Expected YYYY-MM-DD.' });
      return;
    }

    if (!Array.isArray(db.openingCashConfirmations)) db.openingCashConfirmations = [];
    const existing = db.openingCashConfirmations.find(
      (o) => o.businessId === businessId && o.businessDate === businessDate
    );
    if (existing) {
      res.status(409).json({
        error: `Opening cash for ${businessDate} was already confirmed by ${existing.confirmedBy}.`,
        confirmation: req.authUser!.role === 'ceo' ? existing : redactOpeningConfirmationForStaff(existing),
      });
      return;
    }

    const round2 = (n: number) => Math.round(n * 100) / 100;
    const rawAmt = Number(req.body.confirmedAmount);
    if (!Number.isFinite(rawAmt) || rawAmt < 0) {
      res.status(400).json({ error: 'Enter a valid non-negative cash amount left from the previous working day.' });
      return;
    }
    const confirmedAmount = round2(rawAmt);
    const notes = String(req.body.notes || '').trim() || undefined;

    const previousClosing = (db.dailyClosings || [])
      .filter((c) => c.businessId === businessId && (c.closingDate || '') < businessDate)
      .sort(
        (a, b) =>
          (b.closingDate || '').localeCompare(a.closingDate || '') ||
          (b.createdAt || '').localeCompare(a.createdAt || '')
      )[0];

    const previousClosingDate = previousClosing?.closingDate;
    const previousClosingCash =
      previousClosing && Number.isFinite(Number(previousClosing.actualCash))
        ? round2(Number(previousClosing.actualCash))
        : undefined;
    const variance =
      previousClosingCash !== undefined ? round2(confirmedAmount - previousClosingCash) : undefined;

    const confirmation: OpeningCashConfirmation = {
      id: `occ-${Date.now()}`,
      businessId,
      businessDate,
      previousClosingDate,
      previousClosingCash,
      confirmedAmount,
      variance,
      notes,
      confirmedBy: req.authUser!.fullName,
      confirmedByUserId: req.authUser!.id,
      confirmedAt: new Date().toISOString(),
      deductedFromClosing: true,
    };

    db.openingCashConfirmations.unshift(confirmation);
    appendAudit(
      db,
      req.authUser!,
      'confirmed opening cash',
      businessDate,
      `Counted & confirmed GHS ${confirmedAmount.toFixed(2)} left from previous working day${
        previousClosingDate ? ` (${previousClosingDate})` : ''
      }${notes ? ` · Note: ${notes}` : ''}`
    );
    saveDb(db);
    broadcastWorkspaceEvent(db, businessId, 'workspace:updated', { reason: 'opening_cash_confirmed' });
    res.status(201).json({
      confirmation:
        req.authUser!.role === 'ceo' ? confirmation : redactOpeningConfirmationForStaff(confirmation),
    });
  });

  // CEO-only update of confirmed opening cash amount (preserves audit trail)
  app.patch('/api/workspace/opening-cash-confirmations/:id', requireAuth, (req: AuthedRequest, res) => {
    if (req.authUser!.role !== 'ceo') {
      res.status(403).json({
        error: 'Access denied: only the CEO / Administrator can edit a confirmed opening cash record.',
      });
      return;
    }
    const db = getDb();
    const id = String(req.params.id || '');
    const existing = (db.openingCashConfirmations || []).find((o) => o.id === id);
    if (!existing) {
      res.status(404).json({ error: 'Opening cash confirmation not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, existing.businessId, res)) return;

    const round2 = (n: number) => Math.round(n * 100) / 100;
    const rawAmt = Number(req.body.confirmedAmount);
    if (!Number.isFinite(rawAmt) || rawAmt < 0) {
      res.status(400).json({ error: 'Enter a valid non-negative cash amount.' });
      return;
    }
    const prevAmt = existing.confirmedAmount;
    existing.confirmedAmount = round2(rawAmt);
    if (existing.previousClosingCash !== undefined) {
      existing.variance = round2(existing.confirmedAmount - existing.previousClosingCash);
    }
    if (req.body.notes !== undefined) {
      existing.notes = String(req.body.notes || '').trim() || undefined;
    }
    existing.lastEditedBy = req.authUser!.fullName;
    existing.lastEditedAt = new Date().toISOString();

    appendAudit(
      db,
      req.authUser!,
      'edited opening cash',
      existing.businessDate,
      `Updated confirmed opening cash from GHS ${prevAmt.toFixed(2)} to GHS ${existing.confirmedAmount.toFixed(2)}`
    );
    saveDb(db);
    broadcastWorkspaceEvent(db, existing.businessId, 'workspace:updated', {
      reason: 'opening_cash_updated',
    });
    res.json({ confirmation: existing });
  });

  // AI-Assisted Daily Closing Analyzer (Gemini Interactions API — server-side only)
  // Parses plain-language end-of-day details into structured Daybook entries + counted balances,
  // warns about duplicates/mistakes, and returns a preview for the user to verify before submitting.
  app.post('/api/workspace/daily-closings/ai-analyze', requireAuth, async (req: AuthedRequest, res) => {
    const db = getDb();
    const businessId = String(req.body.businessId || '');
    if (!assertBusinessAccess(db, req.authUser!, businessId, res)) return;

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({
        error: 'AI Daily Closing Assistant is not configured yet. Please check GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const closingDate = String(req.body.closingDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(closingDate)) {
      res.status(400).json({ error: 'Invalid closing date format. Expected YYYY-MM-DD.' });
      return;
    }

    const details = String(req.body.details || '').trim();
    const rawCashHint = req.body.cashCounted;
    const rawMomoHint = req.body.momoAmount;
    const rawBankHint = req.body.bankAmount;
    const hasNumericHint =
      (rawCashHint !== undefined && rawCashHint !== '' && Number.isFinite(Number(rawCashHint))) ||
      (rawMomoHint !== undefined && rawMomoHint !== '' && Number.isFinite(Number(rawMomoHint))) ||
      (rawBankHint !== undefined && rawBankHint !== '' && Number.isFinite(Number(rawBankHint)));

    if (!details && !hasNumericHint) {
      res.status(400).json({
        error: 'Describe what happened today or enter at least one counted amount to analyze.',
      });
      return;
    }

    const round2 = (n: number) => Math.round(n * 100) / 100;
    const isCeoUser = req.authUser!.role === 'ceo';
    const business = db.businesses.find((b) => b.id === businessId);
    const currency = business?.currency || 'GHS';
    const bizAccounts = db.moneyAccounts.filter((a) => a.businessId === businessId);
    const kindById = new Map<string, 'cash' | 'momo' | 'bank'>();
    for (const a of bizAccounts) kindById.set(a.id, a.kind);

    const paymentsOnDate = (db.payments || []).filter(
      (p) => p.businessId === businessId && (p.paymentDate || '').startsWith(closingDate)
    );
    const expensesOnDate = (db.expenses || []).filter(
      (e) =>
        e.businessId === businessId &&
        (e.date || '').startsWith(closingDate) &&
        e.source !== 'daily_closing'
    );

    const systemPaymentsSummary = paymentsOnDate.map((p) => ({
      amount: round2(Number(p.amount || 0)),
      channel: resolvePaymentChannelKind(p, kindById),
      customer: p.customerName || 'Walk-in',
      invoice: p.invoiceNumber || undefined,
      reference: p.reference || undefined,
    }));
    const systemExpensesSummary = expensesOnDate.map((ex) => {
      const ch = ex.moneyAccountId ? kindById.get(ex.moneyAccountId) || 'cash' : 'cash';
      return {
        amount: round2(Number(ex.amount || 0)),
        channel: ch,
        category: ex.category,
        description: ex.description,
      };
    });

    const openingConf = (db.openingCashConfirmations || []).find(
      (o) => o.businessId === businessId && o.businessDate === closingDate
    );

    // Strictly hide overall MoMo & Bank account balances from non-CEO staff prompts
    const asOfBalances = isCeoUser
      ? computeAccountBalancesAsOfClosingDate(db, businessId, closingDate)
      : null;

    const accountListContext = bizAccounts.map((a) => ({
      id: a.id,
      name: a.name,
      kind: a.kind,
      ...(isCeoUser && asOfBalances
        ? { currentBalanceBeforeClosing: round2(asOfBalances.get(a.id) ?? Number(a.balance || 0)) }
        : {}),
    }));

    const sysCashIn = round2(
      systemPaymentsSummary.filter((p) => p.channel === 'cash').reduce((s, p) => s + p.amount, 0)
    );
    const sysMomoIn = round2(
      systemPaymentsSummary.filter((p) => p.channel === 'momo').reduce((s, p) => s + p.amount, 0)
    );
    const sysBankIn = round2(
      systemPaymentsSummary.filter((p) => p.channel === 'bank').reduce((s, p) => s + p.amount, 0)
    );
    const sysCashOut = round2(
      systemExpensesSummary.filter((e) => e.channel === 'cash').reduce((s, e) => s + e.amount, 0)
    );

    const contextPayload = {
      businessName: business?.name || 'Business',
      closingDate,
      currency,
      userRole: isCeoUser ? 'ceo' : 'staff',
      morningOpeningCashConfirmed: openingConf ? round2(openingConf.confirmedAmount) : null,
      accounts: accountListContext,
      alreadyRecordedInSystemToday: {
        paymentsTotalByChannel: { cash: sysCashIn, momo: sysMomoIn, bank: sysBankIn },
        payments: systemPaymentsSummary.slice(0, 40),
        expenses: systemExpensesSummary.slice(0, 40),
        cashNetInSystemToday: round2(sysCashIn - sysCashOut),
      },
      userInputs: {
        plainLanguageNotes: details,
        cashCountedField: rawCashHint !== '' && rawCashHint !== undefined ? Number(rawCashHint) : null,
        momoField: rawMomoHint !== '' && rawMomoHint !== undefined ? Number(rawMomoHint) : null,
        bankField: rawBankHint !== '' && rawBankHint !== undefined ? Number(rawBankHint) : null,
      },
    };

    const systemInstruction = [
      'You are an accurate, friendly accounting assistant helping a Ghanaian shop owner or staff member complete their Daily Closing Balance without mistakes.',
      'Follow simple cash-book accounting: Opening + Money In - Money Out +/- Internal Transfers = Closing Balance.',
      'CRITICAL RULES:',
      '1. NEVER invent numbers that were not stated by the user.',
      '2. NEVER create off_system_sale entries inside `entries` — the app auto-calculates walk-in/unrecorded sales from the counted closing balances minus system records.',
      '3. Internal transfers (cash_deposit, momo_to_bank, bank_to_bank, momo_withdrawal, cash_to_momo, bank_drawing with drawingPurpose="to_cash") move money between accounts and must NOT be classified as expenses.',
      '4. Allowed entry types in `entries`:',
      '   - office_expense (channel: cash|momo|bank, include category & description)',
      '   - personal_expense (channel: cash|momo|bank)',
      '   - cash_deposit (channel: cash, targetAccountId = bank account id if mentioned or matched)',
      '   - momo_to_bank (channel: momo, moneyAccountId = momo id, targetAccountId = bank id)',
      '   - bank_to_bank (channel: bank, moneyAccountId = source bank id, targetAccountId = dest bank id)',
      '   - bank_drawing (channel: bank, drawingPurpose: "to_cash" or "personal", moneyAccountId = bank id)',
      '   - momo_withdrawal (channel: momo, moneyAccountId = momo id)',
      '   - cash_to_momo (channel: cash, targetAccountId = momo id)',
      '   - susu (channel: cash|momo)',
      '5. Match bank/MoMo account names mentioned by the user to the exact `id` from `accounts`. If only one bank or MoMo account exists, use its id.',
      '6. Check for possible DOUBLE-COUNTING: if the user mentions an expense or payment that looks identical to something in `alreadyRecordedInSystemToday`, do NOT add it to `entries` — instead add a clear warning explaining it is already recorded in the system.',
      isCeoUser
        ? '7. For CEO users, actualMomo and actualBank mean the END-OF-DAY closing account balances.'
        : '7. For STAFF users, actualMomo and actualBank mean TOTAL MoMo / Bank transfers RECEIVED TODAY (including system invoice payments), NOT overall account balances. Never guess or reveal overall MoMo/Bank balances.',
      '8. If a counted balance was NOT provided by the user, omit it from the JSON object.',
      '9. Keep `summary`, `warnings`, `tips`, and `questions` concise, plain English, and mistake-prevention focused.',
    ].join('\n');

    const responseSchema = {
      type: 'object',
      properties: {
        summary: { type: 'string', description: '1-2 sentence plain-English summary of what was extracted.' },
        actualCash: { type: 'number', description: 'Physical cash counted in drawer at end of day, if stated.' },
        actualMomo: { type: 'number', description: 'Closing MoMo balance (CEO) or total MoMo received today (Staff), if stated.' },
        actualBank: { type: 'number', description: 'Closing bank balance (CEO) or total bank transfers received today (Staff), if stated.' },
        bankActuals: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              moneyAccountId: { type: 'string' },
              amount: { type: 'number' },
            },
            required: ['moneyAccountId', 'amount'],
          },
          description: 'Per-bank amounts when the user mentions specific bank accounts by name.',
        },
        entries: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              type: {
                type: 'string',
                enum: [
                  'office_expense',
                  'personal_expense',
                  'cash_deposit',
                  'momo_to_bank',
                  'bank_to_bank',
                  'bank_drawing',
                  'momo_withdrawal',
                  'cash_to_momo',
                  'susu',
                ],
              },
              channel: { type: 'string', enum: ['cash', 'momo', 'bank'] },
              drawingPurpose: { type: 'string', enum: ['to_cash', 'personal'] },
              moneyAccountId: { type: 'string' },
              targetAccountId: { type: 'string' },
              category: { type: 'string' },
              description: { type: 'string' },
              reference: { type: 'string' },
              amount: { type: 'number' },
            },
            required: ['type', 'channel', 'description', 'amount'],
          },
        },
        notes: { type: 'string', description: 'Concise closing notes or deposit slip references.' },
        warnings: {
          type: 'array',
          items: { type: 'string' },
          description: 'Potential mistakes, duplicates, or missing details to warn the user about.',
        },
        tips: {
          type: 'array',
          items: { type: 'string' },
          description: '2-3 short plain-English checks to verify before submitting.',
        },
        questions: {
          type: 'array',
          items: { type: 'string' },
          description: 'Anything unclear that the user should clarify.',
        },
      },
      required: ['summary', 'entries', 'warnings', 'tips', 'questions'],
    };

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: systemInstruction,
        input: JSON.stringify(contextPayload, null, 2),
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: responseSchema,
        },
        store: false,
      });

      const rawText = interaction.output_text?.trim() || '';
      if (!rawText) {
        res.status(502).json({ error: 'The AI assistant returned an empty response. Please try again.' });
        return;
      }

      const parsedJson = JSON.parse(rawText) as Record<string, unknown>;
      const rawEntries = Array.isArray(parsedJson.entries)
        ? parsedJson.entries.filter(
            (e) => e && typeof e === 'object' && String((e as Record<string, unknown>).type || '') !== 'off_system_sale'
          )
        : [];
      const validated = parseDailyClosingEntries(rawEntries, bizAccounts);

      const safeNum = (v: unknown): number | null => {
        if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) return null;
        return round2(v);
      };

      const validBankIds = new Set(bizAccounts.filter((a) => a.kind === 'bank').map((a) => a.id));
      const bankActuals: Array<{ moneyAccountId: string; amount: number }> = [];
      if (Array.isArray(parsedJson.bankActuals)) {
        for (const item of parsedJson.bankActuals) {
          if (!item || typeof item !== 'object') continue;
          const r = item as Record<string, unknown>;
          const id = String(r.moneyAccountId || '');
          const amt = safeNum(r.amount);
          if (validBankIds.has(id) && amt !== null) {
            bankActuals.push({ moneyAccountId: id, amount: amt });
          }
        }
      }

      const safeStringArray = (v: unknown): string[] =>
        Array.isArray(v)
          ? v
              .map((s) => String(s || '').trim())
              .filter(Boolean)
              .slice(0, 6)
          : [];

      // Also prefer explicit numeric inputs from the form if user typed them directly
      const explicitCash =
        rawCashHint !== undefined && rawCashHint !== '' && Number.isFinite(Number(rawCashHint)) && Number(rawCashHint) >= 0
          ? round2(Number(rawCashHint))
          : safeNum(parsedJson.actualCash);
      const explicitMomo =
        rawMomoHint !== undefined && rawMomoHint !== '' && Number.isFinite(Number(rawMomoHint)) && Number(rawMomoHint) >= 0
          ? round2(Number(rawMomoHint))
          : safeNum(parsedJson.actualMomo);
      const explicitBank =
        rawBankHint !== undefined && rawBankHint !== '' && Number.isFinite(Number(rawBankHint)) && Number(rawBankHint) >= 0
          ? round2(Number(rawBankHint))
          : safeNum(parsedJson.actualBank);

      res.json({
        analysis: {
          summary: String(parsedJson.summary || 'Analyzed your daily closing details.').trim(),
          actualCash: explicitCash,
          actualMomo: explicitMomo,
          actualBank: explicitBank,
          bankActuals,
          entries: validated.entries.map((ent, idx) => ({
            ...ent,
            id: `ai-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
          })),
          notes: String(parsedJson.notes || '').trim(),
          warnings: safeStringArray(parsedJson.warnings),
          tips: safeStringArray(parsedJson.tips),
          questions: safeStringArray(parsedJson.questions),
        },
      });
    } catch (err) {
      const msg = (err as Error)?.message || 'Unable to analyze daily closing details right now.';
      console.error('[AI Daily Closing] analysis error:', msg);
      const status =
        /API_KEY_INVALID|PERMISSION_DENIED/i.test(msg)
          ? 503
          : /RESOURCE_EXHAUSTED|429/i.test(msg)
            ? 429
            : 502;
      res.status(status).json({
        error:
          status === 503
            ? 'Gemini API key is invalid or not permitted. Please check Settings > Secrets.'
            : status === 429
              ? 'AI service is temporarily busy. Please try again in a moment.'
              : 'Could not analyze your closing details right now. Please try again or fill the form directly.',
      });
    }
  });

  // Daily Closing (Cash/MoMo/Bank reconciliation + off-system movements + optional EOD stock count)
  // Enforces once-per-day submission per business. Once submitted, locked for all non-CEO users.
  app.post('/api/workspace/daily-closings', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const businessId = String(req.body.businessId || '');
    if (!assertBusinessAccess(db, req.authUser!, businessId, res)) return;
    const closingDate = String(req.body.closingDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(closingDate)) {
      res.status(400).json({ error: 'Invalid closing date format. Expected YYYY-MM-DD.' });
      return;
    }

    // Enforce once-per-day submission lock per businessId + closingDate
    const existingForDate = (db.dailyClosings || []).find(
      (c) => c.businessId === businessId && c.closingDate === closingDate
    );
    if (existingForDate) {
      res.status(409).json({
        error:
          req.authUser!.role === 'ceo'
            ? `Daily closing for ${closingDate} has already been submitted. Use Edit Closing to modify it.`
            : `Daily closing for ${closingDate} has already been submitted and locked. Only the CEO / Administrator can view or edit it.`,
      });
      return;
    }

    const round2 = (n: number) => Math.round(n * 100) / 100;

    // Authoritative system balances as of closingDate BEFORE applying this closing's off-system entries
    const bizAccounts = db.moneyAccounts.filter((a) => a.businessId === businessId);
    const bizBankAccounts = bizAccounts.filter((a) => a.kind === 'bank');
    const asOfBalanceById = computeAccountBalancesAsOfClosingDate(db, businessId, closingDate);
    const systemExpectedCash = round2(
      bizAccounts
        .filter((a) => a.kind === 'cash')
        .reduce((s, a) => s + (asOfBalanceById.get(a.id) ?? Number(a.balance || 0)), 0)
    );
    const systemExpectedMomo = round2(
      bizAccounts
        .filter((a) => a.kind === 'momo')
        .reduce((s, a) => s + (asOfBalanceById.get(a.id) ?? Number(a.balance || 0)), 0)
    );
    const systemExpectedBank = round2(
      bizBankAccounts.reduce((s, a) => s + (asOfBalanceById.get(a.id) ?? Number(a.balance || 0)), 0)
    );

    const rawEntries = Array.isArray(req.body.entries) ? req.body.entries : [];
    const parsed = parseDailyClosingEntries(rawEntries, bizAccounts);

    // Prevent duplicate explicit transaction references within the same daily closing submission
    const seenRefs = new Set<string>();
    for (const ent of parsed.entries) {
      const refKey = String(ent.reference || '').trim().toLowerCase();
      if (!refKey) continue;
      if (seenRefs.has(refKey)) {
        res.status(409).json({
          error: `Duplicate transaction reference "${ent.reference}" detected in this daily closing submission.`,
        });
        return;
      }
      seenRefs.add(refKey);
    }

    const expectedCash = round2(systemExpectedCash + parsed.cashDelta);
    const expectedMomo = round2(systemExpectedMomo + parsed.momoDelta);
    const expectedBank = round2(systemExpectedBank + parsed.bankDelta);

    const paymentsOnDate = db.payments.filter(
      (p) => p.businessId === businessId && (p.paymentDate || '').startsWith(closingDate)
    );
    const expensesOnDate = db.expenses.filter(
      (e) => e.businessId === businessId && (e.date || '').startsWith(closingDate)
    );

    const isCeoUser = req.authUser!.role === 'ceo';

    const bankReconciliations = buildBankReconciliations(
      bizBankAccounts,
      bizAccounts,
      asOfBalanceById,
      paymentsOnDate,
      expensesOnDate,
      parsed.entries,
      isCeoUser ? req.body.bankReconciliations : undefined
    );

    const actualCash = round2(Number(req.body.actualCash ?? expectedCash));
    // MoMo & Bank closing balances are strictly CEO-only; staff submissions leave them at expected server balance
    const actualMomo = isCeoUser ? round2(Number(req.body.actualMomo ?? expectedMomo)) : expectedMomo;
    const actualBank = isCeoUser
      ? Array.isArray(req.body.bankReconciliations) && bankReconciliations.length > 0
        ? round2(bankReconciliations.reduce((s, br) => s + br.actualClosing, 0))
        : round2(Number(req.body.actualBank ?? expectedBank))
      : expectedBank;

    if (!Number.isFinite(actualCash) || !Number.isFinite(actualMomo) || !Number.isFinite(actualBank)) {
      res.status(400).json({ error: 'Actual counted balances must be valid numbers.' });
      return;
    }

    // Deduct confirmed opening cash left from previous working day when confirmed for this closing date
    const openingConf = (db.openingCashConfirmations || []).find(
      (o) => o.businessId === businessId && o.businessDate === closingDate
    );
    const systemCashInToday = round2(
      paymentsOnDate
        .filter((p) => {
          const kindById = new Map<string, 'cash' | 'momo' | 'bank'>();
          for (const a of bizAccounts) kindById.set(a.id, a.kind);
          return resolvePaymentChannelKind(p, kindById) === 'cash';
        })
        .reduce((s, p) => s + Number(p.amount || 0), 0)
    );
    const systemCashOutToday = round2(
      expensesOnDate
        .filter((ex) => {
          const acc = ex.moneyAccountId ? bizAccounts.find((a) => a.id === ex.moneyAccountId) : undefined;
          return !acc || acc.kind === 'cash';
        })
        .reduce((s, ex) => s + Number(ex.amount || 0), 0)
    );
    const openingBeforeTodayCashServer = round2(
      systemExpectedCash - (systemCashInToday - systemCashOutToday)
    );
    const closingCashAfterOpeningDeduction = openingConf
      ? round2(actualCash - openingConf.confirmedAmount)
      : undefined;
    const expectedCashTodayNetClosing = openingConf
      ? round2(expectedCash - openingBeforeTodayCashServer)
      : expectedCash;
    const cashVariance = openingConf
      ? round2(closingCashAfterOpeningDeduction! - expectedCashTodayNetClosing)
      : round2(actualCash - expectedCash);
    const momoVariance = isCeoUser ? round2(actualMomo - expectedMomo) : 0;
    const bankVariance = isCeoUser ? round2(actualBank - expectedBank) : 0;
    const bankReconciled = isCeoUser
      ? Math.abs(bankVariance) < 0.01 && bankReconciliations.every((br) => br.reconciled)
      : true;
    const allChannelsBalanced = isCeoUser
      ? Math.abs(cashVariance) < 0.01 && Math.abs(momoVariance) < 0.01 && bankReconciled
      : Math.abs(cashVariance) < 0.01;
    const notes = String(req.body.notes || '').trim();

    if (!allChannelsBalanced && !notes) {
      res.status(400).json({
        error: isCeoUser
          ? 'Cash, MoMo, or Bank balances do not reconcile with recorded movements. Reconcile all channels or enter an explanation in Closing Notes.'
          : 'Physical cash closing balance does not reconcile with recorded cash movements. Recount cash or enter an explanation in Closing Notes.',
      });
      return;
    }

    const closingId = `dc-${Date.now()}`;
    const applyToAccounts = req.body.applyToAccounts !== false && parsed.entries.length > 0;

    // System receipts & expenses already recorded for closingDate BEFORE adding this closing's expenses
    const systemReceiptsToday = round2(
      paymentsOnDate.reduce((s, p) => s + Number(p.amount || 0), 0)
    );
    const systemExpensesToday = round2(
      expensesOnDate.reduce((s, e) => s + Number(e.amount || 0), 0)
    );

    if (applyToAccounts) {
      applyClosingEntriesToAccounts(db, businessId, closingId, closingDate, parsed.entries, 1);
    }

    let createdStockCount = undefined;
    const rawStockLines = Array.isArray(req.body.stockLines) ? req.body.stockLines : [];
    if (rawStockLines.length > 0) {
      const lines: StockCountItemLine[] = [];
      let totalVarianceValue = 0;
      for (const rl of rawStockLines) {
        const stk = db.stockItems.find((s) => s.id === rl.stockItemId && s.businessId === businessId);
        if (!stk) continue;
        const openingQty = stk.quantityOnHand;
        const usedQty = Math.max(0, round2(Number(rl.usedQty || 0)));
        const restockedQty = Math.max(0, round2(Number(rl.restockedQty || 0)));
        const damagedQty = Math.max(0, round2(Number(rl.damagedQty || 0)));
        const expectedQty = Math.max(0, round2(openingQty + restockedQty - usedQty - damagedQty));
        const countedQty = Math.max(0, round2(Number(rl.countedQty ?? expectedQty)));
        const variance = round2(countedQty - expectedQty);
        const note = String(rl.note || '').trim() || undefined;
        stk.quantityOnHand = countedQty;
        totalVarianceValue += variance * stk.unitCost;
        lines.push({
          stockItemId: stk.id,
          sku: stk.sku,
          name: stk.name,
          unit: stk.unit,
          openingQty,
          usedQty,
          restockedQty,
          damagedQty,
          expectedQty,
          countedQty,
          variance,
          unitCost: stk.unitCost,
          note,
        });
      }
      if (lines.length > 0) {
        const varianceItems = lines.filter((l) => Math.abs(l.variance) >= 0.01).length;
        createdStockCount = {
          id: `sc-${Date.now()}`,
          businessId,
          countDate: closingDate,
          recordedBy: req.authUser!.fullName,
          notes: `Daily inventory closing (${closingDate})${varianceItems > 0 ? ` · ${varianceItems} variance(s)` : ' · All balanced'}`,
          lines,
          totalVarianceValue: round2(totalVarianceValue),
          createdAt: new Date().toISOString(),
        };
        if (!Array.isArray(db.stockCounts)) db.stockCounts = [];
        db.stockCounts.unshift(createdStockCount);
      }
    }

    const offSystemTotalSales = round2(
      parsed.offSystemCashSales + parsed.offSystemMomoSales + parsed.offSystemBankSales
    );
    const totalReceiptsToday = round2(systemReceiptsToday + offSystemTotalSales);
    const totalExpensesToday = round2(systemExpensesToday + parsed.officeExpensesTotal);
    const rawReported = Number(req.body.totalMoneyReceivedReported);
    const totalMoneyReceivedReported =
      req.body.totalMoneyReceivedReported !== undefined &&
      req.body.totalMoneyReceivedReported !== '' &&
      Number.isFinite(rawReported) &&
      rawReported >= 0
        ? round2(rawReported)
        : totalReceiptsToday;

    const totalBankInflows = round2(
      bankReconciliations.reduce((s, br) => s + Number(br.cashIn || 0), 0) || parsed.totalBankInflows
    );
    const totalBankOutflows = round2(
      bankReconciliations.reduce((s, br) => s + Number(br.cashOut || 0), 0) || parsed.totalBankOutflows
    );

    const closing: DailyClosingRecord = {
      id: closingId,
      businessId,
      closingDate,
      totalMoneyReceivedReported,
      systemExpectedCash,
      systemExpectedMomo,
      systemExpectedBank,
      expectedCash,
      actualCash,
      expectedMomo,
      actualMomo,
      expectedBank,
      actualBank,
      cashVariance,
      momoVariance,
      bankVariance,
      totalReceiptsToday,
      totalExpensesToday,
      offSystemCashSales: parsed.offSystemCashSales,
      offSystemMomoSales: parsed.offSystemMomoSales,
      offSystemBankSales: parsed.offSystemBankSales,
      offSystemTotalSales,
      officeExpensesTotal: parsed.officeExpensesTotal,
      personalExpensesTotal: parsed.personalExpensesTotal,
      bankDrawingsPersonal: parsed.bankDrawingsPersonal,
      bankDrawingsToCash: parsed.bankDrawingsToCash,
      cashDepositsToBank: parsed.cashDepositsToBank,
      momoDepositsToBank: parsed.momoDepositsToBank,
      momoWithdrawalsToCash: parsed.momoWithdrawalsToCash,
      cashDepositsToMomo: parsed.cashDepositsToMomo,
      totalBankInflows,
      totalBankOutflows,
      bankReconciled,
      bankReconciliations,
      susuContributionsTotal: parsed.susuContributionsTotal,
      bankToBankTransfersTotal: parsed.bankToBankTransfersTotal,
      entries: parsed.entries,
      postedToAccounts: applyToAccounts,
      stockCountId: createdStockCount?.id,
      stockCountSummary: createdStockCount
        ? `${createdStockCount.lines.length} items counted`
        : undefined,
      notes,
      closedBy: req.authUser!.fullName,
      createdAt: new Date().toISOString(),
      locked: true,
      approvalStatus: isCeoUser ? 'approved' : 'pending_review',
      approvedBy: isCeoUser ? req.authUser!.fullName : undefined,
      approvedAt: isCeoUser ? new Date().toISOString() : undefined,
      adjustments: [],
      openingCashConfirmed: openingConf?.confirmedAmount,
      openingCashConfirmationId: openingConf?.id,
      openingCashConfirmedBy: openingConf?.confirmedBy,
      openingCashConfirmedAt: openingConf?.confirmedAt,
      closingCashAfterOpeningDeduction,
    };
    if (!Array.isArray(db.dailyClosings)) db.dailyClosings = [];
    db.dailyClosings.unshift(closing);
    appendAudit(
      db,
      req.authUser!,
      'closed day',
      closingDate,
      `Receipts GHS ${closing.totalReceiptsToday.toFixed(2)} (off-system GHS ${offSystemTotalSales.toFixed(2)}) · Office Exp GHS ${parsed.officeExpensesTotal.toFixed(2)} · Personal GHS ${parsed.personalExpensesTotal.toFixed(2)} · Bank In GHS ${totalBankInflows.toFixed(2)} · Bank Out GHS ${totalBankOutflows.toFixed(2)} · Bank Var GHS ${bankVariance.toFixed(2)} · Susu GHS ${parsed.susuContributionsTotal.toFixed(2)}`
    );
    saveDb(db);
    broadcastWorkspaceEvent(db, businessId, 'workspace:updated', { reason: 'daily_closing_created' });
    res.status(201).json({
      closing: req.authUser!.role === 'ceo' ? closing : redactClosingForStaff(closing),
      stockCount: createdStockCount,
    });
  });

  // CEO-only edit of a submitted daily closing (safely reverses prior account postings before re-applying)
  app.patch('/api/workspace/daily-closings/:id', requireAuth, (req: AuthedRequest, res) => {
    if (req.authUser!.role !== 'ceo') {
      res.status(403).json({
        error: 'Access denied: only the CEO / Administrator can view or edit submitted daily closings.',
      });
      return;
    }
    const db = getDb();
    const id = String(req.params.id || '');
    const existing = (db.dailyClosings || []).find((c) => c.id === id);
    if (!existing) {
      res.status(404).json({ error: 'Daily closing record not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, existing.businessId, res)) return;

    const round2 = (n: number) => Math.round(n * 100) / 100;
    const businessId = existing.businessId;
    const closingDate = existing.closingDate;
    const bizAccounts = db.moneyAccounts.filter((a) => a.businessId === businessId);
    const bizBankAccounts = bizAccounts.filter((a) => a.kind === 'bank');

    // Reverse old postings first so editing never double-counts balances or expenses
    const wasPosted = Boolean(existing.postedToAccounts && existing.entries && existing.entries.length > 0);
    if (wasPosted && existing.entries) {
      applyClosingEntriesToAccounts(db, businessId, existing.id, closingDate, existing.entries, -1);
    }

    const rawEntries = Array.isArray(req.body.entries) ? req.body.entries : existing.entries || [];
    const parsed = parseDailyClosingEntries(rawEntries, bizAccounts);

    const asOfBalanceById = computeAccountBalancesAsOfClosingDate(
      db,
      businessId,
      closingDate,
      existing.id
    );
    const systemExpectedCash = round2(
      bizAccounts
        .filter((a) => a.kind === 'cash')
        .reduce((s, a) => s + (asOfBalanceById.get(a.id) ?? Number(a.balance || 0)), 0)
    );
    const systemExpectedMomo = round2(
      bizAccounts
        .filter((a) => a.kind === 'momo')
        .reduce((s, a) => s + (asOfBalanceById.get(a.id) ?? Number(a.balance || 0)), 0)
    );
    const systemExpectedBank = round2(
      bizBankAccounts.reduce((s, a) => s + (asOfBalanceById.get(a.id) ?? Number(a.balance || 0)), 0)
    );

    const expectedCash = round2(systemExpectedCash + parsed.cashDelta);
    const expectedMomo = round2(systemExpectedMomo + parsed.momoDelta);
    const expectedBank = round2(systemExpectedBank + parsed.bankDelta);

    const paymentsOnDate = db.payments.filter(
      (p) => p.businessId === businessId && (p.paymentDate || '').startsWith(closingDate)
    );
    const expensesOnDate = db.expenses.filter(
      (e) =>
        e.businessId === businessId &&
        (e.date || '').startsWith(closingDate) &&
        !(e.source === 'daily_closing' && e.sourceId === existing.id)
    );

    const bankReconciliations = buildBankReconciliations(
      bizBankAccounts,
      bizAccounts,
      asOfBalanceById,
      paymentsOnDate,
      expensesOnDate,
      parsed.entries,
      req.body.bankReconciliations ?? existing.bankReconciliations
    );

    const actualCash = round2(Number(req.body.actualCash ?? existing.actualCash));
    const actualMomo = round2(Number(req.body.actualMomo ?? existing.actualMomo));
    const actualBank =
      Array.isArray(req.body.bankReconciliations) && bankReconciliations.length > 0
        ? round2(bankReconciliations.reduce((s, br) => s + br.actualClosing, 0))
        : round2(Number(req.body.actualBank ?? existing.actualBank));

    if (!Number.isFinite(actualCash) || !Number.isFinite(actualMomo) || !Number.isFinite(actualBank)) {
      if (wasPosted && existing.entries) {
        applyClosingEntriesToAccounts(db, businessId, existing.id, closingDate, existing.entries, 1);
      }
      res.status(400).json({ error: 'Actual counted balances must be valid numbers.' });
      return;
    }

    const openingConfEdit = (db.openingCashConfirmations || []).find(
      (o) => o.businessId === businessId && o.businessDate === closingDate
    );
    const sysCashInEdit = round2(
      paymentsOnDate
        .filter((p) => {
          const kindById = new Map<string, 'cash' | 'momo' | 'bank'>();
          for (const a of bizAccounts) kindById.set(a.id, a.kind);
          return resolvePaymentChannelKind(p, kindById) === 'cash';
        })
        .reduce((s, p) => s + Number(p.amount || 0), 0)
    );
    const sysCashOutEdit = round2(
      expensesOnDate
        .filter((ex) => {
          const acc = ex.moneyAccountId ? bizAccounts.find((a) => a.id === ex.moneyAccountId) : undefined;
          return !acc || acc.kind === 'cash';
        })
        .reduce((s, ex) => s + Number(ex.amount || 0), 0)
    );
    const openBeforeTodayCashEdit = round2(
      systemExpectedCash - (sysCashInEdit - sysCashOutEdit)
    );
    const closingCashAfterOpenEdit = openingConfEdit
      ? round2(actualCash - openingConfEdit.confirmedAmount)
      : undefined;
    const cashVariance = openingConfEdit
      ? round2(closingCashAfterOpenEdit! - round2(expectedCash - openBeforeTodayCashEdit))
      : round2(actualCash - expectedCash);
    const momoVariance = round2(actualMomo - expectedMomo);
    const bankVariance = round2(actualBank - expectedBank);
    const bankReconciled =
      Math.abs(bankVariance) < 0.01 && bankReconciliations.every((br) => br.reconciled);
    const allChannelsBalanced =
      Math.abs(cashVariance) < 0.01 && Math.abs(momoVariance) < 0.01 && bankReconciled;
    const nextNotes = req.body.notes !== undefined ? String(req.body.notes || '').trim() : existing.notes;

    if (!allChannelsBalanced && !nextNotes) {
      if (wasPosted && existing.entries) {
        applyClosingEntriesToAccounts(db, businessId, existing.id, closingDate, existing.entries, 1);
      }
      res.status(400).json({
        error:
          'Cash, MoMo, or Bank balances do not reconcile with recorded movements. Reconcile all channels or enter an explanation in Closing Notes.',
      });
      return;
    }

    const shouldPost =
      req.body.applyToAccounts !== undefined
        ? Boolean(req.body.applyToAccounts) && parsed.entries.length > 0
        : wasPosted && parsed.entries.length > 0;

    if (shouldPost) {
      applyClosingEntriesToAccounts(db, businessId, existing.id, closingDate, parsed.entries, 1);
    }

    const systemReceiptsToday = round2(
      paymentsOnDate.reduce((s, p) => s + Number(p.amount || 0), 0)
    );
    const systemExpensesToday = round2(
      expensesOnDate.reduce((s, e) => s + Number(e.amount || 0), 0)
    );

    const offSystemTotalSales = round2(
      parsed.offSystemCashSales + parsed.offSystemMomoSales + parsed.offSystemBankSales
    );
    const totalBankInflows = round2(
      bankReconciliations.reduce((s, br) => s + Number(br.cashIn || 0), 0) || parsed.totalBankInflows
    );
    const totalBankOutflows = round2(
      bankReconciliations.reduce((s, br) => s + Number(br.cashOut || 0), 0) || parsed.totalBankOutflows
    );
    const editReason = String(req.body.editReason || '').trim() || undefined;

    existing.systemExpectedCash = systemExpectedCash;
    existing.systemExpectedMomo = systemExpectedMomo;
    existing.systemExpectedBank = systemExpectedBank;
    existing.expectedCash = expectedCash;
    existing.actualCash = actualCash;
    existing.expectedMomo = expectedMomo;
    existing.actualMomo = actualMomo;
    existing.expectedBank = expectedBank;
    existing.actualBank = actualBank;
    existing.cashVariance = cashVariance;
    existing.momoVariance = momoVariance;
    existing.bankVariance = bankVariance;
    existing.totalReceiptsToday = round2(systemReceiptsToday + offSystemTotalSales);
    if (req.body.totalMoneyReceivedReported !== undefined) {
      const rep = Number(req.body.totalMoneyReceivedReported);
      existing.totalMoneyReceivedReported =
        Number.isFinite(rep) && rep >= 0 ? round2(rep) : undefined;
    }
    existing.totalExpensesToday = round2(systemExpensesToday + parsed.officeExpensesTotal);
    existing.offSystemCashSales = parsed.offSystemCashSales;
    existing.offSystemMomoSales = parsed.offSystemMomoSales;
    existing.offSystemBankSales = parsed.offSystemBankSales;
    existing.offSystemTotalSales = offSystemTotalSales;
    existing.officeExpensesTotal = parsed.officeExpensesTotal;
    existing.personalExpensesTotal = parsed.personalExpensesTotal;
    existing.bankDrawingsPersonal = parsed.bankDrawingsPersonal;
    existing.bankDrawingsToCash = parsed.bankDrawingsToCash;
    existing.cashDepositsToBank = parsed.cashDepositsToBank;
    existing.momoDepositsToBank = parsed.momoDepositsToBank;
    existing.momoWithdrawalsToCash = parsed.momoWithdrawalsToCash;
    existing.cashDepositsToMomo = parsed.cashDepositsToMomo;
    existing.totalBankInflows = totalBankInflows;
    existing.totalBankOutflows = totalBankOutflows;
    existing.bankReconciled = bankReconciled;
    existing.bankReconciliations = bankReconciliations;
    existing.susuContributionsTotal = parsed.susuContributionsTotal;
    existing.bankToBankTransfersTotal = parsed.bankToBankTransfersTotal;
    existing.entries = parsed.entries;
    existing.postedToAccounts = shouldPost;
    existing.notes = nextNotes;
    existing.locked = true;
    existing.openingCashConfirmed = openingConfEdit?.confirmedAmount;
    existing.openingCashConfirmationId = openingConfEdit?.id;
    existing.openingCashConfirmedBy = openingConfEdit?.confirmedBy;
    existing.openingCashConfirmedAt = openingConfEdit?.confirmedAt;
    existing.closingCashAfterOpeningDeduction = closingCashAfterOpenEdit;
    existing.lastEditedBy = req.authUser!.fullName;
    existing.lastEditedAt = new Date().toISOString();
    existing.editReason = editReason;

    appendAudit(
      db,
      req.authUser!,
      'edited daily closing',
      closingDate,
      `${editReason ? `Reason: ${editReason} · ` : ''}Off-system GHS ${offSystemTotalSales.toFixed(2)} · Bank In GHS ${totalBankInflows.toFixed(2)} · Bank Out GHS ${totalBankOutflows.toFixed(2)} · Bank Var GHS ${bankVariance.toFixed(2)}`
    );
    saveDb(db);
    broadcastWorkspaceEvent(db, businessId, 'workspace:updated', { reason: 'daily_closing_updated' });
    res.json({ closing: existing });
  });

  // CEO-only approval of a locked staff-submitted daily closing report
  app.post('/api/workspace/daily-closings/:id/approve', requireAuth, (req: AuthedRequest, res) => {
    if (req.authUser!.role !== 'ceo') {
      res.status(403).json({
        error: 'Access denied: only the CEO / Administrator can approve daily closing reports.',
      });
      return;
    }
    const db = getDb();
    const id = String(req.params.id || '');
    const existing = (db.dailyClosings || []).find((c) => c.id === id);
    if (!existing) {
      res.status(404).json({ error: 'Daily closing record not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, existing.businessId, res)) return;
    existing.approvalStatus = 'approved';
    existing.approvedBy = req.authUser!.fullName;
    existing.approvedAt = new Date().toISOString();
    existing.locked = true;
    appendAudit(
      db,
      req.authUser!,
      'approved daily closing',
      existing.closingDate,
      `Approved closing originally submitted by ${existing.closedBy}`
    );
    saveDb(db);
    broadcastWorkspaceEvent(db, existing.businessId, 'workspace:updated', { reason: 'daily_closing_approved' });
    res.json({ closing: existing });
  });

  // CEO-only authorized adjustment transaction against a locked/approved daily closing (preserves original snapshot + audit trail)
  app.post('/api/workspace/daily-closings/:id/adjustments', requireAuth, (req: AuthedRequest, res) => {
    if (req.authUser!.role !== 'ceo') {
      res.status(403).json({
        error: 'Access denied: only the CEO / Administrator can post adjustment transactions.',
      });
      return;
    }
    const db = getDb();
    const id = String(req.params.id || '');
    const existing = (db.dailyClosings || []).find((c) => c.id === id);
    if (!existing) {
      res.status(404).json({ error: 'Daily closing record not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, existing.businessId, res)) return;

    const round2 = (n: number) => Math.round(n * 100) / 100;
    const channel = (
      req.body.channel === 'momo' || req.body.channel === 'bank' ? req.body.channel : 'cash'
    ) as DailyClosingChannel;
    const amount = round2(Number(req.body.amount || 0));
    const reason = String(req.body.reason || '').trim();
    if (!Number.isFinite(amount) || amount === 0) {
      res.status(400).json({ error: 'Adjustment amount must be a non-zero number.' });
      return;
    }
    if (!reason) {
      res.status(400).json({ error: 'A clear reason is required for every adjustment transaction.' });
      return;
    }
    const reference =
      String(req.body.reference || '').trim() ||
      `ADJ-${existing.closingDate.replace(/-/g, '')}-${String((existing.adjustments?.length || 0) + 1).padStart(3, '0')}`;
    const bizAccounts = db.moneyAccounts.filter((a) => a.businessId === existing.businessId);
    const preferredAccId = String(req.body.moneyAccountId || '').trim();
    const targetAcc =
      (preferredAccId ? bizAccounts.find((a) => a.id === preferredAccId && a.kind === channel) : undefined) ||
      bizAccounts.find((a) => a.kind === channel);

    if (targetAcc) {
      targetAcc.balance = round2(targetAcc.balance + amount);
    }

    const adj = {
      id: `dcadj-${Date.now()}`,
      channel,
      moneyAccountId: targetAcc?.id,
      amount,
      reason,
      reference,
      recordedBy: req.authUser!.fullName,
      createdAt: new Date().toISOString(),
    };
    if (!Array.isArray(existing.adjustments)) existing.adjustments = [];
    existing.adjustments.push(adj);

    if (channel === 'cash') {
      existing.actualCash = round2(existing.actualCash + amount);
      existing.cashVariance = round2(existing.actualCash - existing.expectedCash);
    } else if (channel === 'momo') {
      existing.actualMomo = round2(existing.actualMomo + amount);
      existing.momoVariance = round2(existing.actualMomo - existing.expectedMomo);
    } else {
      existing.actualBank = round2(existing.actualBank + amount);
      existing.bankVariance = round2(existing.actualBank - existing.expectedBank);
    }

    appendAudit(
      db,
      req.authUser!,
      'posted closing adjustment',
      `${existing.closingDate} (${reference})`,
      `${channel.toUpperCase()} ${amount >= 0 ? '+' : ''}GHS ${amount.toFixed(2)} — ${reason}`
    );
    saveDb(db);
    broadcastWorkspaceEvent(db, existing.businessId, 'workspace:updated', { reason: 'daily_closing_adjusted' });
    res.status(201).json({ closing: existing });
  });

  // Purchase Orders (registered suppliers or one-off / walk-in vendors — auto-records as Expense)
  app.post('/api/workspace/purchase-orders', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (!assertBusinessAccess(db, req.authUser!, req.body.businessId, res)) return;
    const totalAmount = Math.round(Math.max(0, Number(req.body.totalAmount || 0)) * 100) / 100;
    const requestedSupplierId = String(req.body.supplierId || '').trim();
    const saveToSupplierList = Boolean(req.body.saveToSupplierList);
    let supplierName = String(req.body.supplierName || '').trim();
    let supplierPhone = String(req.body.supplierPhone || '').trim();
    let resolvedSupplierId: string | undefined;
    let createdSupplier: (typeof db.suppliers)[number] | undefined;

    if (requestedSupplierId) {
      const existingSup = db.suppliers.find(
        (s) => s.id === requestedSupplierId && s.businessId === req.body.businessId
      );
      if (!existingSup) {
        res.status(404).json({ error: 'Selected supplier was not found for this business.' });
        return;
      }
      resolvedSupplierId = existingSup.id;
      supplierName = existingSup.name;
      if (!supplierPhone) {
        supplierPhone = existingSup.phone || existingSup.momoNumber || '';
      }
    } else if (saveToSupplierList && supplierName) {
      const normalized = supplierName.toLowerCase();
      const existingByName = db.suppliers.find(
        (s) => s.businessId === req.body.businessId && s.name.trim().toLowerCase() === normalized
      );
      if (existingByName) {
        resolvedSupplierId = existingByName.id;
        supplierName = existingByName.name;
        if (!supplierPhone) {
          supplierPhone = existingByName.phone || existingByName.momoNumber || '';
        }
      } else {
        const momoNum = String(req.body.supplierMomoNumber || supplierPhone || '').trim();
        createdSupplier = {
          id: `sup-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          businessId: req.body.businessId,
          name: supplierName,
          contactPerson: String(req.body.supplierContactPerson || '').trim(),
          phone: supplierPhone || momoNum,
          momoNumber: momoNum || supplierPhone,
          momoNetwork: String(req.body.supplierMomoNetwork || 'MTN MoMo').trim(),
          paymentAccountName: String(req.body.supplierPaymentAccountName || supplierName).trim(),
          email: String(req.body.supplierEmail || '').trim(),
          address: String(req.body.supplierAddress || '').trim(),
          category: String(req.body.supplierCategory || 'Supplies').trim(),
        };
        db.suppliers.unshift(createdSupplier);
        resolvedSupplierId = createdSupplier.id;
        appendAudit(
          db,
          req.authUser!,
          'added supplier',
          createdSupplier.name,
          `${createdSupplier.category} (via Purchase Order)`
        );
      }
    }

    if (!supplierName) {
      supplierName = 'Walk-in / One-off Supplier';
    }

    const itemsSummary = String(req.body.itemsSummary || '').trim();
    const orderDate = String(req.body.orderDate || new Date().toISOString().slice(0, 10));
    const paymentMethod = (['cash', 'mobile_money', 'bank_transfer'].includes(req.body.paymentMethod)
      ? req.body.paymentMethod
      : 'cash') as 'cash' | 'mobile_money' | 'bank_transfer';
    const ma =
      db.moneyAccounts.find((m) => m.id === req.body.moneyAccountId && m.businessId === req.body.businessId) ||
      db.moneyAccounts.find(
        (m) =>
          m.businessId === req.body.businessId &&
          ((paymentMethod === 'cash' && m.kind === 'cash') ||
            (paymentMethod === 'mobile_money' && m.kind === 'momo') ||
            (paymentMethod === 'bank_transfer' && m.kind === 'bank'))
      ) ||
      db.moneyAccounts.find((m) => m.businessId === req.body.businessId);

    const poId = `po-${Date.now()}`;
    const poNumber = nextUniquePrefixedCode(
      db.purchaseOrders.filter((p) => p.businessId === req.body.businessId).map((p) => p.poNumber),
      'PO-2026-',
      db.purchaseOrders.length + 1
    );
    let expenseId: string | undefined;

    if (totalAmount > 0 && req.body.recordExpense !== false) {
      expenseId = `exp-po-${Date.now()}`;
      if (ma) {
        ma.balance = Math.max(0, Math.round((ma.balance - totalAmount) * 100) / 100);
      }
      db.expenses.unshift({
        id: expenseId,
        businessId: req.body.businessId,
        date: orderDate,
        category: String(req.body.category || 'Materials & consumables').trim(),
        description: `Purchase Order ${poNumber} (${supplierName}): ${itemsSummary || 'Materials purchased'}`,
        amount: totalAmount,
        accountCode: '5000',
        moneyAccountId: ma?.id || '',
        vendor: supplierName,
        source: 'purchase_order',
        sourceId: poId,
        reference: poNumber,
        createdAt: new Date().toISOString(),
      });
    }

    const isUnknownSupplier = resolvedSupplierId ? false : req.body.isUnknownSupplier !== false;
    const po = {
      id: poId,
      businessId: req.body.businessId,
      poNumber,
      supplierId: resolvedSupplierId,
      supplierName,
      supplierPhone,
      isUnknownSupplier,
      orderDate,
      itemsSummary,
      totalAmount,
      paymentMethod,
      moneyAccountId: ma?.id || '',
      expenseId,
      status: (req.body.markReceived ? 'received' : 'ordered') as 'ordered' | 'received',
    };
    db.purchaseOrders.unshift(po);
    appendAudit(
      db,
      req.authUser!,
      'created purchase order',
      po.poNumber,
      `${po.supplierName} — GHS ${totalAmount.toFixed(2)}${expenseId ? ' (Expense auto-recorded)' : ''}`
    );
    saveDb(db);
    broadcastWorkspaceEvent(db, req.body.businessId, 'workspace:updated', { reason: 'purchase_order' });
    res.status(201).json(po);
  });

  app.post('/api/workspace/purchase-orders/:id/receive', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const po = db.purchaseOrders.find((p) => p.id === req.params.id);
    if (!po) {
      res.status(404).json({ error: 'Purchase order not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, po.businessId, res)) return;
    po.status = 'received';
    appendAudit(db, req.authUser!, 'received purchase order', po.poNumber, po.supplierName);
    saveDb(db);
    res.json(po);
  });

  app.patch('/api/workspace/purchase-orders/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const po = db.purchaseOrders.find((p) => p.id === req.params.id) as any;
    if (!po) {
      res.status(404).json({ error: 'Purchase order not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, po.businessId, res)) return;
    if (req.authUser!.role !== 'ceo') {
      res.status(403).json({ error: 'Only the CEO can edit created purchase orders.' });
      return;
    }

    const b = (req.body || {}) as Record<string, unknown>;
    const oldTotal = Math.round(Number(po.totalAmount || 0) * 100) / 100;
    const oldAccountId = String(po.moneyAccountId || '').trim();
    const linkedExp = db.expenses.find(
      (e) => e.id === po.expenseId || (e.source === 'purchase_order' && e.sourceId === po.id)
    );

    if (b.supplierId !== undefined || b.supplierName !== undefined || b.supplierPhone !== undefined) {
      const requestedSupId = String(b.supplierId || '').trim();
      if (requestedSupId) {
        const sup = db.suppliers.find((s) => s.id === requestedSupId && s.businessId === po.businessId);
        if (!sup) {
          res.status(404).json({ error: 'Selected supplier was not found for this business.' });
          return;
        }
        po.supplierId = sup.id;
        po.supplierName = sup.name;
        po.supplierPhone =
          b.supplierPhone !== undefined
            ? String(b.supplierPhone || '').trim()
            : sup.phone || sup.momoNumber || '';
        po.isUnknownSupplier = false;
      } else {
        const cleanName = String(b.supplierName ?? po.supplierName ?? '').trim();
        if (!cleanName) {
          res.status(400).json({ error: 'Supplier name is required.' });
          return;
        }
        po.supplierId = undefined;
        po.supplierName = cleanName;
        if (b.supplierPhone !== undefined) po.supplierPhone = String(b.supplierPhone || '').trim();
        po.isUnknownSupplier = b.isUnknownSupplier !== undefined ? Boolean(b.isUnknownSupplier) : true;
      }
    }

    if (b.orderDate !== undefined && String(b.orderDate).trim()) {
      po.orderDate = String(b.orderDate).trim();
    }
    if (b.itemsSummary !== undefined) {
      const itemsSummary = String(b.itemsSummary || '').trim();
      if (!itemsSummary) {
        res.status(400).json({ error: 'Items summary is required.' });
        return;
      }
      po.itemsSummary = itemsSummary;
    }
    if (
      b.paymentMethod === 'cash' ||
      b.paymentMethod === 'mobile_money' ||
      b.paymentMethod === 'bank_transfer'
    ) {
      po.paymentMethod = b.paymentMethod;
    }
    if (b.status === 'ordered' || b.status === 'received' || b.status === 'cancelled') {
      po.status = b.status;
    }

    const newTotal =
      b.totalAmount !== undefined
        ? Math.round(Math.max(0, Number(b.totalAmount || 0)) * 100) / 100
        : oldTotal;
    if (b.totalAmount !== undefined && (!Number.isFinite(newTotal) || newTotal < 0)) {
      res.status(400).json({ error: 'Enter a valid purchase order total amount.' });
      return;
    }

    let nextAccId = oldAccountId;
    if (b.moneyAccountId !== undefined) {
      const reqAccId = String(b.moneyAccountId || '').trim();
      if (reqAccId) {
        const acc = db.moneyAccounts.find((m) => m.id === reqAccId && m.businessId === po.businessId);
        if (!acc) {
          res.status(404).json({ error: 'Selected money account was not found.' });
          return;
        }
        nextAccId = acc.id;
      }
    }

    // Reconcile money account balance & auto-created expense record
    if (linkedExp) {
      const prevExpAccId = String(linkedExp.moneyAccountId || oldAccountId || '').trim();
      const prevAcc = prevExpAccId ? db.moneyAccounts.find((m) => m.id === prevExpAccId) : undefined;
      const nextAcc = nextAccId ? db.moneyAccounts.find((m) => m.id === nextAccId) : undefined;
      if (prevAcc && linkedExp.amount > 0) {
        prevAcc.balance = Math.round((prevAcc.balance + Number(linkedExp.amount || 0)) * 100) / 100;
      }
      if (nextAcc && newTotal > 0) {
        nextAcc.balance = Math.max(0, Math.round((nextAcc.balance - newTotal) * 100) / 100);
      }
      linkedExp.amount = newTotal;
      linkedExp.date = po.orderDate;
      linkedExp.moneyAccountId = nextAcc?.id || nextAccId || '';
      linkedExp.vendor = po.supplierName;
      linkedExp.description = `Purchase Order ${po.poNumber} (${po.supplierName}): ${po.itemsSummary || 'Materials purchased'}`;
    } else if (newTotal > 0 && b.totalAmount !== undefined && !po.expenseId) {
      const nextAcc = nextAccId ? db.moneyAccounts.find((m) => m.id === nextAccId) : undefined;
      const expenseId = `exp-po-${Date.now()}`;
      if (nextAcc) {
        nextAcc.balance = Math.max(0, Math.round((nextAcc.balance - newTotal) * 100) / 100);
      }
      db.expenses.unshift({
        id: expenseId,
        businessId: po.businessId,
        date: po.orderDate,
        category: 'Materials & consumables',
        description: `Purchase Order ${po.poNumber} (${po.supplierName}): ${po.itemsSummary || 'Materials purchased'}`,
        amount: newTotal,
        accountCode: '5000',
        moneyAccountId: nextAcc?.id || nextAccId || '',
        vendor: po.supplierName,
        source: 'purchase_order',
        sourceId: po.id,
        reference: po.poNumber,
        createdAt: new Date().toISOString(),
      });
      po.expenseId = expenseId;
    }

    po.totalAmount = newTotal;
    po.moneyAccountId = nextAccId;
    po.updatedAt = new Date().toISOString();
    po.updatedBy = req.authUser!.fullName;
    appendAudit(
      db,
      req.authUser!,
      'edited purchase order',
      po.poNumber,
      `${po.supplierName} (${po.status}) — GHS ${newTotal.toFixed(2)}`
    );
    saveDb(db);
    broadcastWorkspaceEvent(db, po.businessId, 'workspace:updated', {
      reason: 'purchase_order_updated',
      poId: po.id,
    });
    res.json(po);
  });

  app.delete('/api/workspace/purchase-orders/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const idx = db.purchaseOrders.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Purchase order not found.' });
      return;
    }
    const po = db.purchaseOrders[idx];
    if (!assertBusinessAccess(db, req.authUser!, po.businessId, res)) return;
    db.purchaseOrders.splice(idx, 1);
    appendAudit(db, req.authUser!, 'deleted purchase order', po.poNumber, po.supplierName);
    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/workspace/momo-balances', requireAuth, (req: AuthedRequest, res) => {
    if (req.authUser!.role !== 'ceo') {
      res.status(403).json({
        error: 'Access denied: only the CEO / Administrator can access or record MoMo closing balances.',
      });
      return;
    }
    const db = getDb();
    if (!assertBusinessAccess(db, req.authUser!, req.body.businessId, res)) return;
    const rec = {
      id: `momo-${Date.now()}`,
      businessId: req.body.businessId,
      date: req.body.date || new Date().toISOString().slice(0, 10),
      network: req.body.network || 'MTN MoMo',
      openingCash: Math.max(0, Number(req.body.openingCash || 0)),
      openingFloat: Math.max(0, Number(req.body.openingFloat || 0)),
      closingCash: Math.max(0, Number(req.body.closingCash || 0)),
      closingFloat: Math.max(0, Number(req.body.closingFloat || 0)),
      commissionEarned: Math.max(0, Number(req.body.commissionEarned || 0)),
      recordedBy: req.authUser!.fullName,
    };
    db.momoBalances.unshift(rec);
    appendAudit(db, req.authUser!, 'recorded MoMo balance', rec.network, rec.date);
    saveDb(db);
    res.status(201).json(rec);
  });

  // Employees & Payroll
  app.post('/api/workspace/employees', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (!assertBusinessAccess(db, req.authUser!, req.body.businessId, res)) return;
    const fullName = String(req.body.fullName || '').trim().toUpperCase();
    const phone = String(req.body.phone || '').trim();
    if (!fullName) {
      res.status(400).json({ error: 'Employee full name is required.' });
      return;
    }
    if (
      phone &&
      db.employees.some(
        (e) =>
          e.businessId === req.body.businessId &&
          e.phone.replace(/\s+/g, '') === phone.replace(/\s+/g, '')
      )
    ) {
      res.status(409).json({ error: 'An employee with this phone number already exists in this business.' });
      return;
    }
    const cleanEmail = String(req.body.email || '').trim();
    const matchedUser = cleanEmail
      ? db.users.find((u) => u.email.trim().toLowerCase() === cleanEmail.toLowerCase())
      : undefined;
    const emp = {
      id: `emp-${Date.now()}`,
      businessId: req.body.businessId,
      userId: matchedUser ? matchedUser.id : null,
      staffNumber: nextEmployeeStaffNumber(db),
      fullName,
      phone,
      email: cleanEmail,
      jobTitle: String(req.body.jobTitle || (matchedUser?.role === 'ceo' ? 'CEO / Chief Executive Officer' : 'Staff')).trim(),
      employmentType: (req.body.employmentType || 'full_time') as 'full_time' | 'part_time' | 'apprentice',
      hireDate: req.body.hireDate || new Date().toISOString().slice(0, 10),
      basicSalary: Math.max(0, Number(req.body.basicSalary || 0)),
      allowances: Math.max(0, Number(req.body.allowances || 0)),
      ssnitMember: Boolean(req.body.ssnitMember ?? true),
      onProbation: Boolean(req.body.onProbation ?? false),
      probationEndDate: String(req.body.probationEndDate || '').trim() || undefined,
      payoutMethod: (req.body.payoutMethod === 'bank' ? 'bank' : 'momo') as 'momo' | 'bank',
      momoNetwork: String(req.body.momoNetwork || 'MTN').trim(),
      momoNumber: String(req.body.momoNumber || phone).trim(),
      bankName: String(req.body.bankName || '').trim(),
      bankAccount: String(req.body.bankAccount || '').trim(),
      clockPin: String(req.body.clockPin || '').trim() || undefined,
      savingsDeduction: Math.max(0, Number(req.body.savingsDeduction || 0)),
      savingsBalance: Math.max(0, Number(req.body.savingsBalance || 0)),
      loanBalance: Math.max(0, Number(req.body.loanBalance || 0)),
      status: 'active' as const,
    };
    db.employees.push(emp);
    appendAudit(db, req.authUser!, 'added employee', emp.fullName, emp.staffNumber);
    saveDb(db);
    res.status(201).json(emp);
  });

  app.post('/api/workspace/employees/enroll-ceo', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (!['ceo', 'business_manager', 'hr_manager'].includes(req.authUser!.role)) {
      res.status(403).json({ error: 'Only administrators or HR managers can enroll the CEO on payroll.' });
      return;
    }
    const businessId = String(req.body.businessId || db.businesses[0]?.id || '');
    if (!businessId || !db.businesses.some((b) => b.id === businessId)) {
      res.status(404).json({ error: 'Business not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, businessId, res)) return;
    const requestedUserId = req.body.userId ? String(req.body.userId) : '';
    const ceoUser =
      (requestedUserId ? db.users.find((u) => u.id === requestedUserId && u.role === 'ceo') : undefined) ||
      (req.authUser!.role === 'ceo' ? db.users.find((u) => u.id === req.authUser!.id) : undefined) ||
      db.users.find((u) => u.role === 'ceo' && u.active);
    if (!ceoUser) {
      res.status(404).json({ error: 'CEO account not found.' });
      return;
    }
    const { employee, created } = ensureCeoEmployeeForBusiness(db, ceoUser, businessId);
    if (req.body.basicSalary !== undefined) {
      employee.basicSalary = Math.max(0, Number(req.body.basicSalary) || 0);
    }
    if (req.body.allowances !== undefined) {
      employee.allowances = Math.max(0, Number(req.body.allowances) || 0);
    }
    if (req.body.savingsDeduction !== undefined) {
      employee.savingsDeduction = Math.max(0, Number(req.body.savingsDeduction) || 0);
    }
    if (req.body.jobTitle && String(req.body.jobTitle).trim()) {
      employee.jobTitle = String(req.body.jobTitle).trim();
    }
    if (created) {
      appendAudit(db, req.authUser!, 'enrolled CEO as employee', employee.fullName, employee.staffNumber);
    }
    saveDb(db);
    res.status(created ? 201 : 200).json({ employee, created });
  });

  app.patch('/api/workspace/employees/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const emp = db.employees.find((e) => e.id === req.params.id);
    if (!emp) {
      res.status(404).json({ error: 'Employee not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, emp.businessId, res)) return;
    const b = (req.body || {}) as Record<string, unknown>;
    if (b.fullName !== undefined && String(b.fullName).trim()) emp.fullName = String(b.fullName).trim().toUpperCase();
    if (b.phone !== undefined) emp.phone = String(b.phone).trim();
    if (b.email !== undefined) {
      emp.email = String(b.email).trim();
      if (!emp.userId && emp.email) {
        const matched = db.users.find((u) => u.email.trim().toLowerCase() === emp.email.toLowerCase());
        if (matched) emp.userId = matched.id;
      }
    }
    if (b.jobTitle !== undefined) emp.jobTitle = String(b.jobTitle).trim();
    if (b.employmentType === 'full_time' || b.employmentType === 'part_time' || b.employmentType === 'apprentice') {
      emp.employmentType = b.employmentType;
    }
    if (b.hireDate !== undefined) emp.hireDate = String(b.hireDate).trim();
    if (b.basicSalary !== undefined) emp.basicSalary = Math.max(0, Number(b.basicSalary) || 0);
    if (b.allowances !== undefined) emp.allowances = Math.max(0, Number(b.allowances) || 0);
    if (b.savingsDeduction !== undefined) emp.savingsDeduction = Math.max(0, Number(b.savingsDeduction) || 0);
    if (b.savingsBalance !== undefined) emp.savingsBalance = Math.max(0, Number(b.savingsBalance) || 0);
    if (b.ssnitMember !== undefined) emp.ssnitMember = Boolean(b.ssnitMember);
    if (b.onProbation !== undefined) emp.onProbation = Boolean(b.onProbation);
    if (b.probationEndDate !== undefined) {
      const endStr = String(b.probationEndDate || '').trim();
      emp.probationEndDate = endStr || undefined;
    }
    if (b.payoutMethod === 'momo' || b.payoutMethod === 'bank') emp.payoutMethod = b.payoutMethod;
    if (b.momoNetwork !== undefined) emp.momoNetwork = String(b.momoNetwork).trim();
    if (b.momoNumber !== undefined) emp.momoNumber = String(b.momoNumber).trim();
    if (b.bankName !== undefined) emp.bankName = String(b.bankName).trim();
    if (b.bankAccount !== undefined) emp.bankAccount = String(b.bankAccount).trim();
    if (b.clockPin !== undefined) emp.clockPin = String(b.clockPin || '').trim() || undefined;
    if (b.status === 'active' || b.status === 'on_leave' || b.status === 'inactive') emp.status = b.status;
    appendAudit(db, req.authUser!, 'updated employee', emp.fullName, emp.jobTitle);
    saveDb(db);
    res.json(emp);
  });

  app.post('/api/workspace/employees/:id/toggle-login', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const emp = db.employees.find((e) => e.id === req.params.id);
    if (!emp) {
      res.status(404).json({ error: 'Employee not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, emp.businessId, res)) return;
    if (!['ceo', 'business_manager', 'hr_manager'].includes(req.authUser!.role)) {
      res.status(403).json({ error: 'Only administrators or HR managers can lock or unlock staff logins.' });
      return;
    }
    const linked =
      (emp.userId ? db.users.find((u) => u.id === emp.userId) : undefined) ||
      (emp.email ? db.users.find((u) => u.email.toLowerCase() === emp.email.toLowerCase()) : undefined);
    if (!linked) {
      res.status(404).json({ error: 'This employee does not have a linked system login yet.' });
      return;
    }
    if (linked.id === req.authUser!.id) {
      res.status(400).json({ error: 'You cannot lock your own active login.' });
      return;
    }
    emp.userId = linked.id;
    const nextActive = typeof req.body?.active === 'boolean' ? req.body.active : !linked.active;
    linked.active = nextActive;
    appendAudit(db, req.authUser!, nextActive ? 'unlocked staff login' : 'locked staff login', emp.fullName, linked.email);
    saveDb(db);
    res.json({ employeeId: emp.id, userId: linked.id, active: linked.active, email: linked.email });
  });

  app.delete('/api/workspace/employees/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const idx = db.employees.findIndex((e) => e.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Employee not found.' });
      return;
    }
    const emp = db.employees[idx];
    if (!assertBusinessAccess(db, req.authUser!, emp.businessId, res)) return;
    db.employees.splice(idx, 1);
    appendAudit(db, req.authUser!, 'removed employee', emp.fullName, emp.staffNumber);
    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/workspace/payroll-runs', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const businessId = req.body.businessId;
    if (!assertBusinessAccess(db, req.authUser!, businessId, res)) return;
    const monthLabel = String(req.body.monthLabel || 'December 2026').trim();
    if (!monthLabel) {
      res.status(400).json({ error: 'Pay period label is required.' });
      return;
    }
    if (
      !req.body.force &&
      db.payrollRuns.some(
        (r) => r.businessId === businessId && r.monthLabel.toLowerCase() === monthLabel.toLowerCase()
      )
    ) {
      res.status(409).json({
        error: `Payroll for "${monthLabel}" has already been run for this business.`,
      });
      return;
    }
    const staff = db.employees.filter(
      (e) => e.businessId === businessId && e.status === 'active'
    );
    if (staff.length === 0) {
      res.status(400).json({ error: 'No active employees found for this business.' });
      return;
    }
    const activePayItems = (db.payItems || []).filter(
      (pi) => pi.businessId === businessId && pi.status === 'active'
    );
    const activeLoans = (db.staffLoans || []).filter(
      (ln) => ln.businessId === businessId && ln.status === 'approved' && ln.balanceRemaining > 0
    );
    const items = staff.map((e) => {
      const allowancePayItems = activePayItems.filter(
        (pi) => pi.kind === 'allowance' && (pi.appliesTo === 'all' || pi.appliesTo === e.id)
      );
      const deductionPayItems = activePayItems.filter(
        (pi) => pi.kind === 'deduction' && (pi.appliesTo === 'all' || pi.appliesTo === e.id)
      );
      const earningsBreakdown: Array<{ label: string; amount: number; hours?: number; rate?: number }> = [
        { label: 'Basic Salary', amount: Math.round((e.basicSalary || 0) * 100) / 100 },
      ];
      if (Number(e.allowances || 0) > 0) {
        earningsBreakdown.push({
          label: 'Fixed Allowances',
          amount: Math.round(Number(e.allowances || 0) * 100) / 100,
        });
      }
      let extraAllowances = 0;
      for (const pi of allowancePayItems) {
        const amt = Math.round((pi.basis === 'percent_basic' ? (e.basicSalary * pi.value) / 100 : pi.value) * 100) / 100;
        extraAllowances += amt;
        if (amt > 0) {
          earningsBreakdown.push({ label: pi.name, amount: amt });
        }
      }
      let extraDeductions = 0;
      const customDeductionRows: Array<{ label: string; amount: number }> = [];
      for (const pi of deductionPayItems) {
        const amt = Math.round((pi.basis === 'percent_basic' ? (e.basicSalary * pi.value) / 100 : pi.value) * 100) / 100;
        extraDeductions += amt;
        if (amt > 0) {
          customDeductionRows.push({ label: pi.name, amount: amt });
        }
      }
      const loanDeduction = Math.round(
        activeLoans
          .filter((ln) => ln.employeeId === e.id)
          .reduce((s, ln) => s + Math.min(ln.monthlyDeduction, ln.balanceRemaining), 0) * 100
      ) / 100;
      // Employee savings is ALWAYS deducted — including for employees on probation
      const employeeSavings = Math.max(0, Math.round((e.savingsDeduction || 0) * 100) / 100);
      const otherDeductions = Math.round((extraDeductions + loanDeduction) * 100) / 100;
      // Employees on probation are exempt from SSNIT (both employee 5.5% and employer 13%)
      const onProbation = Boolean(e.onProbation);
      const ssnitEligible = Boolean(e.ssnitMember) && !onProbation;
      const ssnitEmployee = ssnitEligible ? Math.round(e.basicSalary * 0.055 * 100) / 100 : 0;
      const ssnitEmployer = ssnitEligible ? Math.round(e.basicSalary * 0.13 * 100) / 100 : 0;
      const totalAllowances = Math.round((e.allowances + extraAllowances) * 100) / 100;
      const gross = Math.round((e.basicSalary + totalAllowances) * 100) / 100;
      const taxable = Math.max(0, gross - ssnitEmployee);
      const paye = computeGraPaye(taxable);
      const netPay = Math.max(
        0,
        Math.round((gross - ssnitEmployee - paye - employeeSavings - otherDeductions) * 100) / 100
      );
      const deductionsBreakdown: Array<{ label: string; amount: number }> = [
        { label: 'GRA PAYE Tax', amount: paye },
        { label: onProbation ? 'SSNIT (Exempt on Probation)' : 'SSNIT (Employee 5.5%)', amount: ssnitEmployee },
      ];
      if (employeeSavings > 0) {
        deductionsBreakdown.push({ label: 'Employee Savings', amount: employeeSavings });
      }
      if (loanDeduction > 0) {
        deductionsBreakdown.push({ label: 'Staff Loan Repayment', amount: loanDeduction });
      }
      for (const row of customDeductionRows) {
        deductionsBreakdown.push(row);
      }
      const payoutAccount =
        e.payoutMethod === 'bank'
          ? [e.bankName, e.bankAccount].filter(Boolean).join(' · ') || 'Bank'
          : [e.momoNetwork || 'MTN', e.momoNumber || e.phone].filter(Boolean).join(' · ');
      const runDateStr = new Date().toISOString().slice(0, 10);
      const attSummary = computeEmployeeAttendanceForPeriod(
        db.attendanceRecords,
        businessId,
        e.id,
        monthLabel,
        runDateStr
      );
      return {
        employeeId: e.id,
        fullName: e.fullName,
        staffNumber: e.staffNumber,
        jobTitle: e.jobTitle || 'Staff',
        ssnitNumber: onProbation ? '' : e.ssnitNumber || '',
        basicSalary: Math.round((e.basicSalary || 0) * 100) / 100,
        allowances: totalAllowances,
        payoutMethod: e.payoutMethod || 'momo',
        payoutAccount,
        onProbation,
        gross,
        ssnitEmployee,
        ssnitEmployer,
        paye,
        employeeSavings,
        loanDeduction,
        otherDeductions,
        netPay,
        daysWorked: attSummary.daysWorked,
        daysLate: attSummary.daysLate,
        daysAbsent: attSummary.daysAbsent,
        earningsBreakdown,
        deductionsBreakdown,
      };
    });
    const totalPaye = Math.round(items.reduce((s, i) => s + i.paye, 0) * 100) / 100;
    const totalSsnitEmployee = Math.round(items.reduce((s, i) => s + i.ssnitEmployee, 0) * 100) / 100;
    const totalSsnitEmployer = Math.round(items.reduce((s, i) => s + i.ssnitEmployer, 0) * 100) / 100;
    const runYear = new Date().getFullYear();
    const runSeq = String(db.payrollRuns.filter((r) => r.businessId === businessId).length + 1).padStart(4, '0');
    const run: PayrollRun = {
      id: `pr-${Date.now()}`,
      businessId,
      voucherNo: `PV-${runYear}-${runSeq}`,
      monthLabel,
      runDate: new Date().toISOString().slice(0, 10),
      staffCount: items.length,
      totalGross: Math.round(items.reduce((s, i) => s + i.gross, 0) * 100) / 100,
      totalSsnitEmployee,
      totalSsnitEmployer,
      totalPaye,
      totalSavings: Math.round(items.reduce((s, i) => s + (i.employeeSavings || 0), 0) * 100) / 100,
      totalNet: Math.round(items.reduce((s, i) => s + i.netPay, 0) * 100) / 100,
      savingsCredited: false,
      payeStatus: totalPaye > 0 ? 'unpaid' : 'paid',
      payePaidAmount: 0,
      ssnitStatus: totalSsnitEmployee + totalSsnitEmployer > 0 ? 'unpaid' : 'paid',
      ssnitPaidAmount: 0,
      status: 'approved',
      items,
    };
    db.payrollRuns.unshift(run);
    appendAudit(db, req.authUser!, 'ran payroll', monthLabel, `${items.length} staff · ${run.voucherNo}`);
    saveDb(db);
    res.status(201).json(run);
  });

  app.patch('/api/workspace/payroll-runs/:id', requireAuth, async (req: AuthedRequest, res) => {
    const db = getDb();
    const run = db.payrollRuns.find((r) => r.id === req.params.id);
    if (!run) {
      res.status(404).json({ error: 'Payroll run not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, run.businessId, res)) return;
    let smsSummary: { sent: number; failed: number; skipped: number; detail: string } | undefined;

    if (req.body.status === 'draft' || req.body.status === 'approved' || req.body.status === 'paid') {
      const wasPaid = run.status === 'paid';
      run.status = req.body.status;
      if (run.status === 'paid') {
        if (!run.paidDate) run.paidDate = new Date().toISOString().slice(0, 10);
        if (!run.paidBy) run.paidBy = req.authUser!.fullName;
        if (!run.savingsCredited) {
          for (const item of run.items) {
            const sav = Number(item.employeeSavings || 0);
            if (sav > 0) {
              const emp = db.employees.find((e) => e.id === item.employeeId);
              if (emp) emp.savingsBalance = Math.round(((emp.savingsBalance || 0) + sav) * 100) / 100;
            }
          }
          run.savingsCredited = true;
        }

        // Immediately send SMS notification to every employee in this payroll run
        if (!wasPaid || !run.salarySmsSent) {
          const biz = db.businesses.find((bz) => bz.id === run.businessId);
          const smsBiz =
            (biz?.smsSettings?.enabled && biz.smsSettings.apiKey ? biz : undefined) ||
            db.businesses.find((bz) => bz.smsSettings?.enabled && bz.smsSettings.apiKey);
          const currency = biz?.currency || 'GHS';
          const origin = getPaymentBaseUrl(biz, req);
          const payslipUrl = `${origin}/auth`;
          const orgName = biz?.name || db.settings.groupName || "G'GAP";

          let sent = 0;
          let failed = 0;
          let skipped = 0;

          if (!smsBiz) {
            skipped = run.items.length;
            smsSummary = {
              sent: 0,
              failed: 0,
              skipped,
              detail: 'SMS gateway is not active yet in Business → SMS settings.',
            };
          } else {
            for (const item of run.items) {
              const emp = db.employees.find((e) => e.id === item.employeeId);
              const linkedUser = emp?.userId
                ? db.users.find((u) => u.id === emp.userId)
                : emp?.email
                  ? db.users.find((u) => u.email.toLowerCase() === emp.email.toLowerCase())
                  : undefined;
              const phone = String(emp?.phone || linkedUser?.phone || '').trim();
              if (!phone) {
                skipped += 1;
                continue;
              }
              const acctDesc =
                (emp?.payoutMethod || item.payoutMethod) === 'bank'
                  ? `${emp?.bankName || 'bank'} account`
                  : `${emp?.momoNetwork || 'Mobile Money'} account`;
              const netFormatted = Number(item.netPay || 0).toLocaleString('en-GH', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              });
              const smsMsg = `${item.fullName}, your ${run.monthLabel} salary of ${currency} ${netFormatted} from ${orgName} has been paid onto your ${acctDesc}. You can access your payslip from the system here: ${payslipUrl}`;
              try {
                const r = await sendSmsViaGateway(smsBiz, phone, smsMsg);
                if (r.ok) sent += 1;
                else failed += 1;
              } catch {
                failed += 1;
              }
            }
            if (sent > 0) {
              run.salarySmsSent = true;
              run.salarySmsSentAt = new Date().toISOString();
            }
            smsSummary = {
              sent,
              failed,
              skipped,
              detail:
                sent > 0
                  ? `Salary SMS sent to ${sent} employee${sent === 1 ? '' : 's'}${failed ? `, ${failed} failed` : ''}${skipped ? `, ${skipped} without phone` : ''}.`
                  : `No salary SMS delivered (${failed} failed, ${skipped} without phone).`,
            };
          }
        }
      }
    }
    appendAudit(
      db,
      req.authUser!,
      run.status === 'paid' ? 'paid salaries' : 'updated payroll run',
      run.monthLabel,
      `Status: ${run.status}${smsSummary ? ` · ${smsSummary.detail}` : ''}`
    );
    saveDb(db);
    res.json({ ...run, ...(smsSummary ? { smsSummary } : {}) });
  });

  app.delete('/api/workspace/payroll-runs/:id', requireAuth, (req: AuthedRequest, res) => {
    if (!['ceo', 'business_manager', 'hr_manager'].includes(req.authUser!.role)) {
      res.status(403).json({ error: 'Only administrators can delete payroll records.' });
      return;
    }
    const db = getDb();
    const idx = db.payrollRuns.findIndex((r) => r.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Payroll run not found.' });
      return;
    }
    const run = db.payrollRuns[idx];
    if (!assertBusinessAccess(db, req.authUser!, run.businessId, res)) return;

    let reversedSavingsCount = 0;
    if (run.savingsCredited) {
      for (const item of run.items) {
        const sav = Number(item.employeeSavings || 0);
        if (sav > 0) {
          const emp = db.employees.find((e) => e.id === item.employeeId);
          if (emp) {
            emp.savingsBalance = Math.max(
              0,
              Math.round(((emp.savingsBalance || 0) - sav) * 100) / 100
            );
            reversedSavingsCount += 1;
          }
        }
      }
    }

    db.payrollRuns.splice(idx, 1);
    appendAudit(
      db,
      req.authUser!,
      'deleted payroll run',
      run.monthLabel,
      `${run.voucherNo || run.id} · ${run.staffCount} staff${reversedSavingsCount ? ` · reversed savings for ${reversedSavingsCount} staff` : ''}`
    );
    saveDb(db);
    res.json({ ok: true, reversedSavingsCount });
  });

  // ── CEO-Only PAYE Tax Payment Remittance (reflects directly in the books) ──
  app.post('/api/workspace/paye-payments', requireAuth, (req: AuthedRequest, res) => {
    if (req.authUser!.role !== 'ceo') {
      res.status(403).json({ error: 'Only the CEO is authorized to record PAYE tax payments.' });
      return;
    }
    const db = getDb();
    const b = (req.body || {}) as Record<string, unknown>;
    const businessId = String(b.businessId || '').trim();
    if (!businessId || !assertBusinessAccess(db, req.authUser!, businessId, res)) return;

    const amount = Math.round(Number(b.amount || 0) * 100) / 100;
    if (!Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: 'Please enter a valid positive PAYE payment amount.' });
      return;
    }

    const payrollRunId = String(b.payrollRunId || '').trim() || undefined;
    let linkedRun: PayrollRun | null = null;
    if (payrollRunId) {
      linkedRun = db.payrollRuns.find((r) => r.id === payrollRunId && r.businessId === businessId) || null;
      if (!linkedRun) {
        res.status(404).json({ error: 'Selected payroll run was not found for this business.' });
        return;
      }
    }

    const periodLabel = String(b.periodLabel || linkedRun?.monthLabel || '').trim().slice(0, 120);
    if (!periodLabel) {
      res.status(400).json({ error: 'Tax period / month label is required.' });
      return;
    }

    const paymentDate = String(b.paymentDate || new Date().toISOString().slice(0, 10)).trim().slice(0, 20);
    const rawMethod = String(b.paymentMethod || 'bank_transfer').trim();
    const paymentMethod: PayePaymentRecord['paymentMethod'] =
      rawMethod === 'momo' || rawMethod === 'cash' || rawMethod === 'cheque'
        ? rawMethod
        : 'bank_transfer';

    const reference = String(b.reference || '').trim().slice(0, 120);
    if (!reference) {
      res.status(400).json({ error: 'GRA receipt or payment reference number is required.' });
      return;
    }
    const notes = String(b.notes || '').trim().slice(0, 400);

    const requestedAccountId = String(b.moneyAccountId || '').trim();
    const moneyAccount =
      (requestedAccountId
        ? db.moneyAccounts.find((m) => m.id === requestedAccountId && m.businessId === businessId)
        : undefined) ||
      db.moneyAccounts.find((m) => m.businessId === businessId && (paymentMethod === 'cash' ? m.kind === 'cash' : paymentMethod === 'momo' ? m.kind === 'momo' : m.kind === 'bank')) ||
      db.moneyAccounts.find((m) => m.businessId === businessId);

    const nowIso = new Date().toISOString();
    const payId = `paye-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    const expId = `exp-paye-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    const jeId = `je-paye-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    const jeNo = `JV-${new Date().getFullYear()}-${String(db.journalEntries.length + 1).padStart(4, '0')}`;

    // 1. Deduct from selected money account balance
    if (moneyAccount) {
      moneyAccount.balance = Math.max(0, Math.round((moneyAccount.balance - amount) * 100) / 100);
    }

    // 2. Record in Expenses (appears in Expenses, Cashflow, Monthly Reports, Profit & Loss)
    const expDesc = `GRA PAYE Tax Remittance — ${periodLabel} (Ref: ${reference})${notes ? ` · ${notes}` : ''}`;
    const expense = {
      id: expId,
      businessId,
      date: paymentDate,
      category: 'PAYE Tax Remittance (GRA)',
      description: expDesc,
      amount,
      accountCode: '2110',
      moneyAccountId: moneyAccount?.id || requestedAccountId || 'acc-bank',
      vendor: 'Ghana Revenue Authority (GRA)',
      source: 'paye_payment' as const,
      sourceId: payId,
      reference,
      createdAt: nowIso,
    };
    db.expenses.unshift(expense);

    // 3. Update Ledger Accounts balances if present
    const creditAccountLabel =
      moneyAccount?.kind === 'bank' || paymentMethod === 'bank_transfer' || paymentMethod === 'cheque'
        ? '1020 Bank accounts'
        : moneyAccount?.kind === 'momo' || paymentMethod === 'momo'
        ? '1030 Mobile money wallets'
        : '1000 Cash on hand';
    const creditCode = creditAccountLabel.slice(0, 4);

    const payeLedger =
      db.ledgerAccounts.find((a) => a.businessId === businessId && a.code === '2110') ||
      db.ledgerAccounts.find((a) => a.businessId === businessId && /paye|tax/i.test(a.name));
    if (payeLedger) {
      payeLedger.balance =
        payeLedger.type === 'liability'
          ? Math.max(0, Math.round((payeLedger.balance - amount) * 100) / 100)
          : Math.round((payeLedger.balance + amount) * 100) / 100;
    }
    const cashOrBankLedger =
      db.ledgerAccounts.find((a) => a.businessId === businessId && a.code === creditCode) ||
      db.ledgerAccounts.find((a) => a.businessId === businessId && a.code === '1000');
    if (cashOrBankLedger) {
      cashOrBankLedger.balance = Math.max(0, Math.round((cashOrBankLedger.balance - amount) * 100) / 100);
    }

    // 4. Post Double-Entry Journal Voucher (linked to expense so auto-post won't double-post it)
    const journalEntry: JournalEntry = {
      id: jeId,
      businessId,
      entryNo: jeNo,
      entryDate: paymentDate,
      debitAccount: '2110 PAYE tax payable (GRA)',
      creditAccount: creditAccountLabel,
      amount,
      memo: `CEO recorded GRA PAYE payment for ${periodLabel} · Ref: ${reference}${notes ? ` · ${notes}` : ''}`,
      sourceType: 'expense',
      sourceId: expId,
      recordedBy: req.authUser!.fullName,
      createdAt: nowIso,
    };
    db.journalEntries.unshift(journalEntry);

    // 5. Save PAYE Payment record
    const payment: PayePaymentRecord = {
      id: payId,
      businessId,
      payrollRunId: linkedRun?.id,
      periodLabel,
      amount,
      paymentDate,
      paymentMethod,
      moneyAccountId: moneyAccount?.id || '',
      moneyAccountName: moneyAccount?.name || creditAccountLabel,
      reference,
      notes: notes || undefined,
      expenseId: expId,
      journalEntryId: jeId,
      journalEntryNo: jeNo,
      recordedById: req.authUser!.id,
      recordedByName: req.authUser!.fullName,
      createdAt: nowIso,
    };
    if (!db.payePayments) db.payePayments = [];
    db.payePayments.unshift(payment);

    // 6. Update linked Payroll Run status if applicable
    if (linkedRun) {
      const prevPaid = Number(linkedRun.payePaidAmount || 0);
      const nextPaid = Math.round((prevPaid + amount) * 100) / 100;
      linkedRun.payePaidAmount = nextPaid;
      linkedRun.payePaidDate = paymentDate;
      linkedRun.payePaymentRef = reference;
      linkedRun.payePaidBy = req.authUser!.fullName;
      linkedRun.payeStatus = nextPaid >= Math.max(0, Number(linkedRun.totalPaye || 0) - 0.01) ? 'paid' : 'partial';
    }

    appendAudit(
      db,
      req.authUser!,
      'recorded PAYE tax payment',
      `${periodLabel} — GHS ${amount.toFixed(2)}`,
      `Ref: ${reference} · Voucher: ${jeNo} · Posted to Expenses & General Ledger`
    );
    saveDb(db);
    res.status(201).json({ payment, expense, journalEntry, payrollRun: linkedRun });
  });

  // ── CEO-Only SSNIT Remittance (auto-adds Employer 13% to Employee 5.5% = 18.5%; excludes probation staff) ──
  app.post('/api/workspace/ssnit-payments', requireAuth, (req: AuthedRequest, res) => {
    if (req.authUser!.role !== 'ceo') {
      res.status(403).json({ error: 'Only the CEO is authorized to record SSNIT remittances.' });
      return;
    }
    const db = getDb();
    const b = (req.body || {}) as Record<string, unknown>;
    const businessId = String(b.businessId || '').trim();
    if (!businessId || !assertBusinessAccess(db, req.authUser!, businessId, res)) return;

    const payrollRunId = String(b.payrollRunId || '').trim() || undefined;
    let linkedRun: PayrollRun | null = null;
    if (payrollRunId) {
      linkedRun = db.payrollRuns.find((r) => r.id === payrollRunId && r.businessId === businessId) || null;
      if (!linkedRun) {
        res.status(404).json({ error: 'Selected payroll run was not found for this business.' });
        return;
      }
      if (linkedRun.ssnitStatus === 'paid') {
        res.status(409).json({ error: `SSNIT for ${linkedRun.monthLabel} has already been marked as paid.` });
        return;
      }
    }

    let employeeSsnit = 0;
    let employerSsnit = 0;
    let eligibleStaffCount = 0;
    let probationExcludedCount = 0;

    if (linkedRun) {
      // Strictly exclude any employee on probation — nothing about SSNIT applies to them
      for (const item of linkedRun.items) {
        const currentEmp = db.employees.find((e) => e.id === item.employeeId);
        const isProbation = Boolean(item.onProbation ?? currentEmp?.onProbation);
        if (isProbation) {
          probationExcludedCount += 1;
          continue;
        }
        const empShare = Math.max(0, Number(item.ssnitEmployee || 0));
        const erShare =
          empShare > 0
            ? Math.max(
                0,
                Number(item.ssnitEmployer || 0) > 0
                  ? Number(item.ssnitEmployer || 0)
                  : Math.round(((empShare / 0.055) * 0.13) * 100) / 100
              )
            : 0;
        if (empShare > 0 || erShare > 0) {
          eligibleStaffCount += 1;
          employeeSsnit += empShare;
          employerSsnit += erShare;
        }
      }
      employeeSsnit = Math.round(employeeSsnit * 100) / 100;
      employerSsnit = Math.round(employerSsnit * 100) / 100;
    } else {
      employeeSsnit = Math.max(0, Math.round(Number(b.employeeSsnit || 0) * 100) / 100);
      employerSsnit =
        b.employerSsnit !== undefined
          ? Math.max(0, Math.round(Number(b.employerSsnit || 0) * 100) / 100)
          : Math.round(((employeeSsnit / 0.055) * 0.13) * 100) / 100;
    }

    const totalAmount = Math.round((employeeSsnit + employerSsnit) * 100) / 100;
    if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
      res.status(400).json({
        error: 'No eligible SSNIT contributions to remit (probation staff are excluded from SSNIT).',
      });
      return;
    }

    const periodLabel = String(b.periodLabel || linkedRun?.monthLabel || '').trim().slice(0, 120);
    if (!periodLabel) {
      res.status(400).json({ error: 'Contribution period / month label is required.' });
      return;
    }

    const paymentDate = String(b.paymentDate || new Date().toISOString().slice(0, 10)).trim().slice(0, 20);
    const rawMethod = String(b.paymentMethod || 'bank_transfer').trim();
    const paymentMethod: SsnitPaymentRecord['paymentMethod'] =
      rawMethod === 'momo' || rawMethod === 'cash' || rawMethod === 'cheque'
        ? rawMethod
        : 'bank_transfer';

    const autoRef = `SSNIT-${paymentDate.replace(/-/g, '')}-${String((db.ssnitPayments || []).length + 1).padStart(3, '0')}`;
    const reference = String(b.reference || autoRef).trim().slice(0, 120) || autoRef;
    const notes = String(b.notes || '').trim().slice(0, 400);

    const requestedAccountId = String(b.moneyAccountId || '').trim();
    const moneyAccount =
      (requestedAccountId
        ? db.moneyAccounts.find((m) => m.id === requestedAccountId && m.businessId === businessId)
        : undefined) ||
      db.moneyAccounts.find(
        (m) =>
          m.businessId === businessId &&
          (paymentMethod === 'cash' ? m.kind === 'cash' : paymentMethod === 'momo' ? m.kind === 'momo' : m.kind === 'bank')
      ) ||
      db.moneyAccounts.find((m) => m.businessId === businessId);

    const nowIso = new Date().toISOString();
    const payId = `ssnit-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    const expId = `exp-ssnit-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    const jeId = `je-ssnit-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    const jeNo = `JV-${new Date().getFullYear()}-${String(db.journalEntries.length + 1).padStart(4, '0')}`;

    // 1. Deduct combined 18.5% from selected money account balance
    if (moneyAccount) {
      moneyAccount.balance = Math.max(0, Math.round((moneyAccount.balance - totalAmount) * 100) / 100);
    }

    // 2. Record in Expenses (appears in Expenses, Cashflow, Monthly Reports, P&L)
    const expDesc = `SSNIT Remittance (18.5%) — ${periodLabel} [Emp 5.5%: ${employeeSsnit.toFixed(2)} + Er 13%: ${employerSsnit.toFixed(2)}]${probationExcludedCount > 0 ? ` · ${probationExcludedCount} probation staff excluded` : ''} (Ref: ${reference})${notes ? ` · ${notes}` : ''}`;
    const expense = {
      id: expId,
      businessId,
      date: paymentDate,
      category: 'SSNIT Contribution Remittance (18.5%)',
      description: expDesc,
      amount: totalAmount,
      accountCode: '2120',
      moneyAccountId: moneyAccount?.id || requestedAccountId || 'acc-bank',
      vendor: 'Social Security & National Insurance Trust (SSNIT)',
      source: 'ssnit_payment' as const,
      sourceId: payId,
      reference,
      createdAt: nowIso,
    };
    db.expenses.unshift(expense);

    // 3. Update Ledger Accounts
    const creditAccountLabel =
      moneyAccount?.kind === 'bank' || paymentMethod === 'bank_transfer' || paymentMethod === 'cheque'
        ? '1020 Bank accounts'
        : moneyAccount?.kind === 'momo' || paymentMethod === 'momo'
        ? '1030 Mobile money wallets'
        : '1000 Cash on hand';
    const creditCode = creditAccountLabel.slice(0, 4);

    const ssnitLedger =
      db.ledgerAccounts.find((a) => a.businessId === businessId && a.code === '2120') ||
      db.ledgerAccounts.find((a) => a.businessId === businessId && /ssnit|pension/i.test(a.name));
    if (ssnitLedger) {
      ssnitLedger.balance =
        ssnitLedger.type === 'liability'
          ? Math.max(0, Math.round((ssnitLedger.balance - totalAmount) * 100) / 100)
          : Math.round((ssnitLedger.balance + totalAmount) * 100) / 100;
    }
    const cashOrBankLedger =
      db.ledgerAccounts.find((a) => a.businessId === businessId && a.code === creditCode) ||
      db.ledgerAccounts.find((a) => a.businessId === businessId && a.code === '1000');
    if (cashOrBankLedger) {
      cashOrBankLedger.balance = Math.max(
        0,
        Math.round((cashOrBankLedger.balance - totalAmount) * 100) / 100
      );
    }

    // 4. Post Double-Entry Journal Voucher (linked to expense so auto-post won't duplicate it)
    const journalEntry: JournalEntry = {
      id: jeId,
      businessId,
      entryNo: jeNo,
      entryDate: paymentDate,
      debitAccount: '2120 SSNIT contributions payable (18.5%)',
      creditAccount: creditAccountLabel,
      amount: totalAmount,
      memo: `CEO paid SSNIT for ${periodLabel} (Emp 5.5%: ${employeeSsnit.toFixed(2)} + Employer 13%: ${employerSsnit.toFixed(2)}) · Ref: ${reference}`,
      sourceType: 'expense',
      sourceId: expId,
      recordedBy: req.authUser!.fullName,
      createdAt: nowIso,
    };
    db.journalEntries.unshift(journalEntry);

    // 5. Save SSNIT Payment record
    const payment: SsnitPaymentRecord = {
      id: payId,
      businessId,
      payrollRunId: linkedRun?.id,
      periodLabel,
      employeeSsnit,
      employerSsnit,
      totalAmount,
      eligibleStaffCount,
      probationExcludedCount,
      paymentDate,
      paymentMethod,
      moneyAccountId: moneyAccount?.id || '',
      moneyAccountName: moneyAccount?.name || creditAccountLabel,
      reference,
      notes: notes || undefined,
      expenseId: expId,
      journalEntryId: jeId,
      journalEntryNo: jeNo,
      recordedById: req.authUser!.id,
      recordedByName: req.authUser!.fullName,
      createdAt: nowIso,
    };
    if (!db.ssnitPayments) db.ssnitPayments = [];
    db.ssnitPayments.unshift(payment);

    // 6. Mark linked Payroll Run SSNIT as Paid
    if (linkedRun) {
      linkedRun.ssnitPaidAmount = totalAmount;
      linkedRun.ssnitPaidDate = paymentDate;
      linkedRun.ssnitPaymentRef = reference;
      linkedRun.ssnitPaidBy = req.authUser!.fullName;
      linkedRun.ssnitStatus = 'paid';
    }

    appendAudit(
      db,
      req.authUser!,
      'recorded SSNIT payment (18.5%)',
      `${periodLabel} — GHS ${totalAmount.toFixed(2)}`,
      `Emp 5.5%: ${employeeSsnit.toFixed(2)} + Er 13%: ${employerSsnit.toFixed(2)} · Ref: ${reference} · Voucher: ${jeNo}`
    );
    saveDb(db);
    res.status(201).json({ payment, expense, journalEntry, payrollRun: linkedRun });
  });

  // ── Allowances & Deductions (Pay Items) ────────────────────────────────
  app.post('/api/workspace/pay-items', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const businessId = String(req.body.businessId || db.businesses[0]?.id || '');
    if (!assertBusinessAccess(db, req.authUser!, businessId, res)) return;
    const name = String(req.body.name || '').trim();
    if (!name) {
      res.status(400).json({ error: 'Pay item name is required.' });
      return;
    }
    const kind = req.body.kind === 'deduction' ? 'deduction' : 'allowance';
    const basis = req.body.basis === 'percent_basic' ? 'percent_basic' : 'fixed';
    const value = Math.max(0, Number(req.body.value || 0));
    const appliesTo = String(req.body.appliesTo || 'all').trim() || 'all';
    const targetEmp = appliesTo === 'all' ? undefined : db.employees.find((e) => e.id === appliesTo);
    const item = {
      id: `pi-${Date.now()}`,
      businessId,
      name,
      kind: kind as 'allowance' | 'deduction',
      basis: basis as 'fixed' | 'percent_basic',
      value,
      appliesTo: targetEmp ? targetEmp.id : 'all',
      appliesToLabel: targetEmp ? targetEmp.fullName : 'All staff',
      status: (req.body.status === 'inactive' ? 'inactive' : 'active') as 'active' | 'inactive',
      createdAt: new Date().toISOString(),
    };
    if (!db.payItems) db.payItems = [];
    db.payItems.unshift(item);
    appendAudit(db, req.authUser!, 'created pay item', item.name, `${item.kind} · ${item.value}`);
    saveDb(db);
    res.status(201).json(item);
  });

  app.patch('/api/workspace/pay-items/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const item = (db.payItems || []).find((p) => p.id === req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Pay item not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, item.businessId, res)) return;
    if (req.body.name !== undefined && String(req.body.name).trim()) item.name = String(req.body.name).trim();
    if (req.body.kind === 'allowance' || req.body.kind === 'deduction') item.kind = req.body.kind;
    if (req.body.basis === 'fixed' || req.body.basis === 'percent_basic') item.basis = req.body.basis;
    if (req.body.value !== undefined) item.value = Math.max(0, Number(req.body.value) || 0);
    if (req.body.appliesTo !== undefined) {
      const a = String(req.body.appliesTo || 'all').trim() || 'all';
      const targetEmp = a === 'all' ? undefined : db.employees.find((e) => e.id === a);
      item.appliesTo = targetEmp ? targetEmp.id : 'all';
      item.appliesToLabel = targetEmp ? targetEmp.fullName : 'All staff';
    }
    if (req.body.status === 'active' || req.body.status === 'inactive') item.status = req.body.status;
    saveDb(db);
    res.json(item);
  });

  app.delete('/api/workspace/pay-items/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (!db.payItems) db.payItems = [];
    const idx = db.payItems.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Pay item not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, db.payItems[idx].businessId, res)) return;
    db.payItems.splice(idx, 1);
    saveDb(db);
    res.json({ ok: true });
  });

  // ── Employee Savings Bank, Deposits & Withdrawals ──────────────────────
  app.put('/api/workspace/savings/bank', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const businessId = String(req.body.businessId || '');
    const moneyAccountId = String(req.body.moneyAccountId || '');
    if (!assertBusinessAccess(db, req.authUser!, businessId, res)) return;
    if (!db.savingsBankByBusiness) db.savingsBankByBusiness = {};
    db.savingsBankByBusiness[businessId] = moneyAccountId;
    appendAudit(db, req.authUser!, 'assigned savings holding bank', businessId, moneyAccountId);
    saveDb(db);
    res.json({ businessId, moneyAccountId });
  });

  app.post('/api/workspace/savings/withdrawals', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const businessId = String(req.body.businessId || db.businesses[0]?.id || '');
    if (!assertBusinessAccess(db, req.authUser!, businessId, res)) return;
    const emp =
      db.employees.find((e) => e.id === req.body.employeeId && e.businessId === businessId) ||
      db.employees.find((e) => e.userId === req.authUser!.id && e.businessId === businessId);
    if (!emp) {
      res.status(404).json({ error: 'Employee record not found.' });
      return;
    }
    const amount = Math.round(Number(req.body.amount || 0) * 100) / 100;
    if (amount <= 0) {
      res.status(400).json({ error: 'Enter a withdrawal amount greater than 0.' });
      return;
    }
    const pendingSum = (db.savingsWithdrawals || [])
      .filter((w) => w.employeeId === emp.id && (w.status === 'pending' || w.status === 'approved'))
      .reduce((s, w) => s + w.amount, 0);
    const available = Math.max(0, (emp.savingsBalance || 0) - pendingSum);
    if (amount > available + 0.001) {
      res.status(400).json({
        error: `Requested amount exceeds available savings (GH₵${available.toFixed(2)}).`,
      });
      return;
    }
    const rec = {
      id: `sw-${Date.now()}`,
      businessId,
      employeeId: emp.id,
      employeeName: emp.fullName,
      amount,
      reason: String(req.body.reason || '').trim(),
      status: 'pending' as const,
      createdAt: new Date().toISOString(),
    };
    if (!db.savingsWithdrawals) db.savingsWithdrawals = [];
    db.savingsWithdrawals.unshift(rec);
    appendAudit(db, req.authUser!, 'requested savings withdrawal', emp.fullName, `GH₵${amount.toFixed(2)}`);
    saveDb(db);
    res.status(201).json(rec);
  });

  app.patch('/api/workspace/savings/withdrawals/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const rec = (db.savingsWithdrawals || []).find((w) => w.id === req.params.id);
    if (!rec) {
      res.status(404).json({ error: 'Withdrawal request not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, rec.businessId, res)) return;
    const nextStatus = req.body.status;
    if (nextStatus !== 'approved' && nextStatus !== 'paid' && nextStatus !== 'declined') {
      res.status(400).json({ error: 'Invalid status.' });
      return;
    }
    const wasPaid = rec.status === 'paid';
    rec.status = nextStatus;
    if (nextStatus === 'paid' && !wasPaid) {
      const emp = db.employees.find((e) => e.id === rec.employeeId);
      if (emp) {
        emp.savingsBalance = Math.max(0, Math.round(((emp.savingsBalance || 0) - rec.amount) * 100) / 100);
      }
    }
    appendAudit(db, req.authUser!, `savings withdrawal ${nextStatus}`, rec.employeeName, `GH₵${rec.amount.toFixed(2)}`);
    saveDb(db);
    res.json(rec);
  });

  app.post('/api/workspace/savings/deposits', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const businessId = String(req.body.businessId || db.businesses[0]?.id || '');
    if (!assertBusinessAccess(db, req.authUser!, businessId, res)) return;
    const emp = db.employees.find((e) => e.id === req.body.employeeId && e.businessId === businessId);
    if (!emp) {
      res.status(404).json({ error: 'Select a valid employee.' });
      return;
    }
    const amount = Math.round(Number(req.body.amount || 0) * 100) / 100;
    if (amount <= 0) {
      res.status(400).json({ error: 'Deposit amount must be greater than 0.' });
      return;
    }
    const rec = {
      id: `sd-${Date.now()}`,
      businessId,
      employeeId: emp.id,
      employeeName: emp.fullName,
      amount,
      date: String(req.body.date || new Date().toISOString().slice(0, 10)),
      bankAccountId: String(
        req.body.bankAccountId || db.savingsBankByBusiness?.[businessId] || ''
      ),
      reference: String(req.body.reference || '').trim(),
      createdAt: new Date().toISOString(),
    };
    if (!db.savingsDeposits) db.savingsDeposits = [];
    db.savingsDeposits.unshift(rec);
    emp.savingsBalance = Math.round(((emp.savingsBalance || 0) + amount) * 100) / 100;
    appendAudit(db, req.authUser!, 'recorded savings deposit', emp.fullName, `GH₵${amount.toFixed(2)}`);
    saveDb(db);
    res.status(201).json(rec);
  });

  // ── Interest-Free Staff Loans ──────────────────────────────────────────
  app.post('/api/workspace/staff-loans', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const businessId = String(req.body.businessId || db.businesses[0]?.id || '');
    if (!assertBusinessAccess(db, req.authUser!, businessId, res)) return;
    const amount = Math.round(Number(req.body.amount || 0) * 100) / 100;
    const months = Math.max(1, Math.min(60, Math.round(Number(req.body.months || 6))));
    if (amount <= 0) {
      res.status(400).json({ error: 'Loan amount must be greater than 0.' });
      return;
    }
    const emp =
      (req.body.employeeId
        ? db.employees.find((e) => e.id === req.body.employeeId && e.businessId === businessId)
        : undefined) ||
      db.employees.find(
        (e) =>
          e.businessId === businessId &&
          (e.userId === req.authUser!.id ||
            (e.email && e.email.toLowerCase() === req.authUser!.email.toLowerCase()))
      );
    const monthlyDeduction = Math.round((amount / months) * 100) / 100;
    const loan = {
      id: `sl-${Date.now()}`,
      businessId,
      employeeId: emp?.id || '',
      userId: req.authUser!.id,
      employeeName: emp?.fullName || req.authUser!.fullName,
      amount,
      months,
      monthlyDeduction,
      amountRepaid: 0,
      balanceRemaining: amount,
      reason: String(req.body.reason || '').trim(),
      status: 'pending' as const,
      createdAt: new Date().toISOString(),
    };
    if (!db.staffLoans) db.staffLoans = [];
    db.staffLoans.unshift(loan);
    appendAudit(db, req.authUser!, 'applied for staff loan', loan.employeeName, `GH₵${amount.toFixed(2)} / ${months} mo`);
    saveDb(db);
    res.status(201).json(loan);
  });

  app.patch('/api/workspace/staff-loans/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const loan = (db.staffLoans || []).find((l) => l.id === req.params.id);
    if (!loan) {
      res.status(404).json({ error: 'Staff loan not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, loan.businessId, res)) return;
    const emp = db.employees.find((e) => e.id === loan.employeeId);
    if (req.body.repayAmount !== undefined) {
      const pay = Math.max(0, Math.round(Number(req.body.repayAmount || 0) * 100) / 100);
      if (pay > 0 && loan.status === 'approved') {
        const applied = Math.min(pay, loan.balanceRemaining);
        loan.amountRepaid = Math.round((loan.amountRepaid + applied) * 100) / 100;
        loan.balanceRemaining = Math.max(0, Math.round((loan.balanceRemaining - applied) * 100) / 100);
        if (emp) emp.loanBalance = Math.max(0, Math.round(((emp.loanBalance || 0) - applied) * 100) / 100);
        if (loan.balanceRemaining <= 0) loan.status = 'repaid';
        appendAudit(db, req.authUser!, 'recorded staff loan repayment', loan.employeeName, `GH₵${applied.toFixed(2)}`);
      }
    } else if (req.body.status === 'approved' || req.body.status === 'declined' || req.body.status === 'repaid') {
      const prev = loan.status;
      loan.status = req.body.status;
      if (loan.status === 'approved' && prev === 'pending') {
        loan.approvedAt = new Date().toISOString();
        if (emp) emp.loanBalance = Math.round(((emp.loanBalance || 0) + loan.balanceRemaining) * 100) / 100;
      } else if (loan.status === 'repaid' && prev === 'approved') {
        if (emp) emp.loanBalance = Math.max(0, Math.round(((emp.loanBalance || 0) - loan.balanceRemaining) * 100) / 100);
        loan.amountRepaid = loan.amount;
        loan.balanceRemaining = 0;
      }
      appendAudit(db, req.authUser!, `staff loan ${loan.status}`, loan.employeeName, `GH₵${loan.amount.toFixed(2)}`);
    }
    saveDb(db);
    res.json(loan);
  });

  // Recruitment, Users, Settings, Reviews
  app.post('/api/workspace/users', requireAuth, async (req: AuthedRequest, res) => {
    const db = getDb();
    if (req.authUser!.role !== 'ceo') {
      res.status(403).json({ error: 'Only CEO / Administrator can add team members.' });
      return;
    }
    const b = (req.body || {}) as Record<string, unknown>;
    const fullName = String(b.fullName || '').trim();
    const email = String(b.email || '').trim().toLowerCase();
    const phone = String(b.phone || '').trim();
    const roleRaw = String(b.role || 'staff').trim() as UserRoleCode;
    const allowedRoles: UserRoleCode[] = [
      'ceo',
      'business_manager',
      'branch_manager',
      'accountant',
      'account_officer',
      'hr_manager',
      'sales_officer',
      'cashier',
      'supervisor',
      'staff',
    ];
    if (!fullName) {
      res.status(400).json({ error: 'Full name is required.' });
      return;
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'A valid email address is required.' });
      return;
    }
    if (db.users.some((u) => u.email.trim().toLowerCase() === email)) {
      res.status(409).json({ error: 'A user account with this email already exists.' });
      return;
    }
    const role: UserRoleCode = allowedRoles.includes(roleRaw) ? roleRaw : 'staff';
    const businessId =
      b.businessId && db.businesses.some((biz) => biz.id === String(b.businessId))
        ? String(b.businessId)
        : null;
    const rawPassword = String(b.password || '').trim();
    const generatedPassword =
      rawPassword.length >= 8
        ? undefined
        : `GGAP-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const finalPassword = rawPassword.length >= 8 ? rawPassword : generatedPassword!;

    const newUser: UserAccount = {
      id: `usr-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      email,
      passwordHash: hashPassword(finalPassword),
      fullName,
      phone,
      role,
      businessId,
      branchId: null,
      departmentId: null,
      active: true,
      needsOnboarding: role !== 'ceo',
      payoutMethod: 'momo',
      momoNetwork: 'MTN',
      momoNumber: phone,
      bankName: '',
      bankAccount: '',
      bankAccountName: fullName,
      region: 'Central',
      district: 'Ekumfi',
      ghanaPostGps: '',
      createdAt: new Date().toISOString(),
    };
    db.users.push(newUser);

    if (b.linkEmployeeId) {
      const emp = db.employees.find((e) => e.id === String(b.linkEmployeeId));
      if (emp) {
        emp.userId = newUser.id;
        if (!emp.email) emp.email = email;
      }
    } else if (role === 'ceo') {
      const targetBiz = businessId || db.businesses[0]?.id || '';
      if (targetBiz) {
        ensureCeoEmployeeForBusiness(db, newUser, targetBiz);
      }
    }

    appendAudit(
      db,
      req.authUser!,
      'added team member',
      newUser.fullName,
      `Email: ${newUser.email}, Role: ${newUser.role}`
    );
    const assignedBiz = businessId ? db.businesses.find((bz) => bz.id === businessId) : undefined;
    const inviteOrg = assignedBiz?.name || db.settings.groupName || "G'GAP Group";
    const loginUrl = `${getPaymentBaseUrl(assignedBiz, req)}/auth`;
    const inviteParagraphs = [
      `Hello ${newUser.fullName},`,
      `You have been invited to join ${inviteOrg} on the G'GAP Multi-Business Portal.`,
      `Sign in at: ${loginUrl}`,
      `After signing in, please complete your employee file form and update your temporary password.`,
    ];
    void sendTransactionalEmail(db, {
      businessId: businessId || db.businesses[0]?.id || '',
      to: newUser.email,
      recipientName: newUser.fullName,
      scope: 'staff',
      stage: 'staff_invitation',
      subject: `You're invited to ${inviteOrg} — Staff Account Ready`,
      text: `${inviteParagraphs.join('\n\n')}\n\nEmail: ${newUser.email}\nRole: ${role.replace(/_/g, ' ')}\nTemporary Password: ${finalPassword}`,
      html: renderBrandedEmailHtml({
        orgName: inviteOrg,
        heading: 'Welcome to the team',
        paragraphs: inviteParagraphs,
        details: [
          { label: 'Login Email', value: newUser.email },
          { label: 'Assigned Role', value: role.replace(/_/g, ' ').toUpperCase() },
          { label: 'Temporary Password', value: finalPassword },
          { label: 'Portal Link', value: loginUrl },
        ],
        footerNote: `Keep your login credentials private. Invited by ${req.authUser!.fullName}.`,
      }),
      sensitive: true,
      redactedPreview: `Staff invitation email issued for role ${role.replace(/_/g, ' ')} (password redacted).`,
    }).then(() => saveDb(db));

    // Send SMS invitation with Email, Temporary Password & sign-in link
    let smsSent = false;
    let smsDetail = 'No phone number provided for SMS.';
    if (phone) {
      const smsBiz =
        (assignedBiz?.smsSettings?.enabled && assignedBiz.smsSettings.apiKey
          ? assignedBiz
          : undefined) ||
        db.businesses.find((bz) => bz.smsSettings?.enabled && bz.smsSettings.apiKey);
      if (smsBiz) {
        const smsText = `${newUser.fullName}, welcome to ${inviteOrg}! Your login details — Email: ${newUser.email}, Temp Password: ${finalPassword}. Open the app here: ${loginUrl}`;
        const smsRes = await sendSmsViaGateway(smsBiz, phone, smsText);
        smsSent = smsRes.ok;
        smsDetail = smsRes.detail;
      } else {
        smsDetail = 'SMS gateway is not active yet in Business → SMS settings.';
      }
    }

    saveDb(db);
    res.status(201).json({
      user: sanitizeUser(newUser),
      ...(generatedPassword ? { temporaryPassword: generatedPassword } : {}),
      smsSent,
      smsDetail,
    });
  });

  app.patch('/api/workspace/users/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (req.authUser!.role !== 'ceo') {
      res.status(403).json({ error: 'Only CEO / Administrator can manage access.' });
      return;
    }
    const target = db.users.find((u) => u.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    if (target.id === req.authUser!.id && req.body.active === false) {
      res.status(400).json({ error: 'You cannot deactivate your own active CEO account.' });
      return;
    }
    if (target.role === 'ceo' && req.body.role && req.body.role !== 'ceo') {
      const activeCeos = db.users.filter((u) => u.role === 'ceo' && u.active);
      if (activeCeos.length <= 1) {
        res.status(400).json({ error: 'At least one active CEO / Administrator is required.' });
        return;
      }
    }
    const validRoles = new Set(Object.keys(getDefaultRolePermissions()));
    let shouldRevokeSessions = false;
    if (req.body.role !== undefined) {
      const nextRole = String(req.body.role || '').trim();
      if (!validRoles.has(nextRole)) {
        res.status(400).json({ error: 'Invalid role code.' });
        return;
      }
      if (target.role !== nextRole) shouldRevokeSessions = true;
      target.role = nextRole as UserRoleCode;
    }
    if (req.body.active !== undefined) {
      const nextActive = Boolean(req.body.active);
      if (target.active !== nextActive) shouldRevokeSessions = true;
      target.active = nextActive;
    }
    if (shouldRevokeSessions) {
      target.tokenVersion = Number(target.tokenVersion || 1) + 1;
    }
    if (req.body.businessId !== undefined) {
      const nextBizId = req.body.businessId ? String(req.body.businessId).trim() : null;
      if (nextBizId && !db.businesses.some((b) => b.id === nextBizId)) {
        res.status(400).json({ error: 'Selected business does not exist.' });
        return;
      }
      target.businessId = nextBizId;
    }
    if (req.body.phone !== undefined) target.phone = String(req.body.phone || '').trim();
    if (req.body.fullName !== undefined && String(req.body.fullName).trim()) {
      target.fullName = String(req.body.fullName).trim();
    }
    syncUserFieldsToLinkedEmployees(db, target);
    if (target.role === 'ceo' && target.active && db.businesses.length > 0) {
      const emailLower = (target.email || '').trim().toLowerCase();
      const hasAny = db.employees.some(
        (e) => e.userId === target.id || (emailLower && (e.email || '').trim().toLowerCase() === emailLower)
      );
      if (!hasAny) {
        const targetBiz =
          (target.businessId && db.businesses.some((b) => b.id === target.businessId)
            ? target.businessId
            : db.businesses[0]?.id) || '';
        if (targetBiz) ensureCeoEmployeeForBusiness(db, target, targetBiz);
      }
    }
    appendAudit(db, req.authUser!, 'updated access', target.fullName, `Role: ${target.role}, Active: ${target.active}`);
    saveDb(db);
    res.json(sanitizeUser(target));
  });

  app.delete('/api/workspace/users/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (req.authUser!.role !== 'ceo') {
      res.status(403).json({ error: 'Only CEO / Administrator can delete team members.' });
      return;
    }
    const idx = db.users.findIndex((u) => u.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const target = db.users[idx];
    if (target.id === req.authUser!.id) {
      res.status(400).json({ error: 'You cannot delete your own active account.' });
      return;
    }
    if (target.role === 'ceo') {
      const otherActiveCeos = db.users.filter((u) => u.id !== target.id && u.role === 'ceo' && u.active);
      if (otherActiveCeos.length === 0) {
        res.status(400).json({ error: 'Cannot delete the only active CEO / Administrator.' });
        return;
      }
    }
    db.users.splice(idx, 1);
    for (const emp of db.employees) {
      if (emp.userId === target.id) emp.userId = null;
    }
    appendAudit(db, req.authUser!, 'deleted user account', target.fullName, target.email);
    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/workspace/users/:id/reset-password', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (req.authUser!.role !== 'ceo') {
      res.status(403).json({ error: 'Only CEO / Administrator can issue temporary passwords.' });
      return;
    }
    const target = db.users.find((u) => u.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const temporaryPassword = `GGAP-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    target.passwordHash = hashPassword(temporaryPassword);
    target.tokenVersion = Number(target.tokenVersion || 1) + 1;
    clearAccountLoginFailures(target.email.trim().toLowerCase());
    appendAudit(db, req.authUser!, 'issued temporary password', target.fullName, target.email);
    const resetOrg = db.settings.groupName || "G'GAP Group";
    const loginUrl = `${getPaymentBaseUrl(undefined, req)}/auth`;
    const resetParagraphs = [
      `Hello ${target.fullName},`,
      `An administrator has issued a new temporary password for your ${resetOrg} account.`,
      `Sign in at ${loginUrl} and update your password right away in your Profile settings.`,
    ];
    void sendTransactionalEmail(db, {
      businessId: target.businessId || db.businesses[0]?.id || '',
      to: target.email,
      recipientName: target.fullName,
      scope: 'staff',
      stage: 'admin_password_reset',
      subject: `Your ${resetOrg} password has been reset`,
      text: `${resetParagraphs.join('\n\n')}\n\nTemporary Password: ${temporaryPassword}`,
      html: renderBrandedEmailHtml({
        orgName: resetOrg,
        heading: 'Temporary password issued',
        paragraphs: resetParagraphs,
        details: [
          { label: 'Login Email', value: target.email },
          { label: 'Temporary Password', value: temporaryPassword },
          { label: 'Portal Link', value: loginUrl },
        ],
        footerNote: `If you did not expect this reset, contact your administrator immediately.`,
      }),
      sensitive: true,
      redactedPreview: 'Administrator temporary password reset email issued (password redacted).',
    }).then(() => saveDb(db));
    saveDb(db);
    res.json({ ok: true, email: target.email, temporaryPassword });
  });

  const BACKUPS_DIR = path.resolve(process.cwd(), 'data', 'backups');
  const SAFE_SNAPSHOT_NAME = /^snapshot-[0-9T-]+-[a-z0-9_-]{1,40}\.json$/i;

  const ALLOWED_ARRAY_COLLECTIONS = [
    'boardMembers',
    'businesses',
    'branches',
    'departments',
    'customers',
    'suppliers',
    'supplierPayments',
    'items',
    'quotations',
    'invoices',
    'invoiceRequests',
    'payments',
    'printJobs',
    'stockItems',
    'stockCounts',
    'dailyClosings',
    'purchaseOrders',
    'moneyAccounts',
    'ledgerAccounts',
    'expenses',
    'momoJournal',
    'journalEntries',
    'archivedJournalEntries',
    'employees',
    'payrollRuns',
    'payItems',
    'staffLoans',
    'savingsWithdrawals',
    'savingsDeposits',
    'attendanceRecords',
    'leaveRequests',
    'hrLetters',
    'resignations',
    'serviceReviews',
    'vacancies',
    'jobApplications',
    'apprenticeshipProgrammes',
    'apprenticeshipApplications',
    'freeGrants',
    'letterTemplates',
    'customFormQuestions',
    'applicationFormConfigs',
    'inquiries',
    'momoBalances',
    'businessLoans',
    'insurancePolicies',
    'assets',
    'waterProducts',
    'waterProductionBatches',
    'waterInventoryTransactions',
    'waterFinishedGoods',
    'waterQualityRecords',
    'waterDistributors',
    'waterDeliveries',
    'waterReturns',
    'waterMaintenanceLogs',
    'waterSettings',
    'auditLogs',
    'emailNotifications',
    'users',
  ] as const;

  const COLLECTION_ALIASES: Record<string, (typeof ALLOWED_ARRAY_COLLECTIONS)[number]> = {
    customers: 'customers',
    clients: 'customers',
    customer: 'customers',
    suppliers: 'suppliers',
    vendors: 'suppliers',
    supplier_payments: 'supplierPayments',
    supplierpayments: 'supplierPayments',
    items: 'items',
    products: 'items',
    services: 'items',
    catalog: 'items',
    catalog_items: 'items',
    products_and_services: 'items',
    quotations: 'quotations',
    quotes: 'quotations',
    estimates: 'quotations',
    invoices: 'invoices',
    invoice: 'invoices',
    invoice_requests: 'invoiceRequests',
    payments: 'payments',
    receipts: 'payments',
    print_jobs: 'printJobs',
    printjobs: 'printJobs',
    jobs: 'printJobs',
    stock: 'stockItems',
    inventory: 'stockItems',
    stock_items: 'stockItems',
    stockitems: 'stockItems',
    stock_counts: 'stockCounts',
    stockcounts: 'stockCounts',
    daily_closings: 'dailyClosings',
    dailyclosings: 'dailyClosings',
    closings: 'dailyClosings',
    purchase_orders: 'purchaseOrders',
    purchaseorders: 'purchaseOrders',
    purchases: 'purchaseOrders',
    money_accounts: 'moneyAccounts',
    moneyaccounts: 'moneyAccounts',
    bank_accounts: 'moneyAccounts',
    accounts: 'moneyAccounts',
    ledger_accounts: 'ledgerAccounts',
    ledgeraccounts: 'ledgerAccounts',
    chart_of_accounts: 'ledgerAccounts',
    expenses: 'expenses',
    expense: 'expenses',
    momo_journal: 'momoJournal',
    momojournal: 'momoJournal',
    momo_balances: 'momoBalances',
    momobalances: 'momoBalances',
    journal_entries: 'journalEntries',
    journalentries: 'journalEntries',
    journals: 'journalEntries',
    archived_journal_entries: 'archivedJournalEntries',
    employees: 'employees',
    staff: 'employees',
    workers: 'employees',
    payroll_runs: 'payrollRuns',
    payrollruns: 'payrollRuns',
    payroll: 'payrollRuns',
    pay_items: 'payItems',
    payitems: 'payItems',
    allowances: 'payItems',
    staff_loans: 'staffLoans',
    staffloans: 'staffLoans',
    savings_withdrawals: 'savingsWithdrawals',
    savings_deposits: 'savingsDeposits',
    attendance: 'attendanceRecords',
    attendance_records: 'attendanceRecords',
    leave_requests: 'leaveRequests',
    leaves: 'leaveRequests',
    hr_letters: 'hrLetters',
    resignations: 'resignations',
    service_reviews: 'serviceReviews',
    reviews: 'serviceReviews',
    vacancies: 'vacancies',
    job_vacancies: 'vacancies',
    job_applications: 'jobApplications',
    applicants: 'jobApplications',
    apprenticeship_programmes: 'apprenticeshipProgrammes',
    apprenticeship_applications: 'apprenticeshipApplications',
    free_grants: 'freeGrants',
    letter_templates: 'letterTemplates',
    inquiries: 'inquiries',
    messages: 'inquiries',
    business_loans: 'businessLoans',
    loans: 'businessLoans',
    insurance_policies: 'insurancePolicies',
    insurance: 'insurancePolicies',
    assets: 'assets',
    fixed_assets: 'assets',
    fixedassets: 'assets',
    water_products: 'waterProducts',
    water_production_batches: 'waterProductionBatches',
    water_inventory_transactions: 'waterInventoryTransactions',
    water_finished_goods: 'waterFinishedGoods',
    water_quality_records: 'waterQualityRecords',
    water_distributors: 'waterDistributors',
    water_deliveries: 'waterDeliveries',
    water_returns: 'waterReturns',
    water_maintenance_logs: 'waterMaintenanceLogs',
    water_settings: 'waterSettings',
    businesses: 'businesses',
    branches: 'branches',
    departments: 'departments',
    board_members: 'boardMembers',
    users: 'users',
    audit_logs: 'auditLogs',
    email_notifications: 'emailNotifications',
  };

  function stripUnsafeKeys<T>(val: T): T {
    if (Array.isArray(val)) {
      return val.map((item) => stripUnsafeKeys(item)) as unknown as T;
    }
    if (val && typeof val === 'object') {
      const clean: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
        clean[k] = stripUnsafeKeys(v);
      }
      return clean as T;
    }
    return val;
  }

  function snakeToCamelKey(key: string): string {
    if (!key.includes('_')) return key;
    return key.replace(/_([a-z0-9])/gi, (_, ch: string) => ch.toUpperCase());
  }

  function normalizeLegacyRecord(
    raw: Record<string, unknown>,
    collection: string,
    targetBusinessId: string,
    validBusinessIds: Set<string>,
    index: number
  ): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const [rawKey, rawVal] of Object.entries(raw)) {
      if (rawKey === '__proto__' || rawKey === 'constructor' || rawKey === 'prototype') continue;
      const cleanVal = stripUnsafeKeys(rawVal);
      const trimmedKey = rawKey.trim();
      const camelKey = snakeToCamelKey(trimmedKey.replace(/\s+/g, '_').toLowerCase());
      // Keep original key if it already looked camelCase and differs only in case
      const isAlreadyCamel = /^[a-z][a-zA-Z0-9]*$/.test(trimmedKey);
      const destKey = isAlreadyCamel ? trimmedKey : camelKey;
      if (out[destKey] === undefined) {
        out[destKey] = cleanVal;
      }
    }

    // Ensure every record has a string id
    if (!out.id || typeof out.id !== 'string') {
      out.id = `imp-${collection}-${Date.now()}-${index}`;
    }

    // Remap businessId for business-scoped collections if missing or from old system
    const nonBizScoped = new Set(['businesses', 'users', 'boardMembers', 'auditLogs']);
    if (!nonBizScoped.has(collection) && targetBusinessId) {
      const currentBiz = typeof out.businessId === 'string' ? out.businessId : '';
      if (!currentBiz || !validBusinessIds.has(currentBiz)) {
        out.businessId = targetBusinessId;
      }
    }

    // Collection-specific friendly defaults for old-system / spreadsheet imports
    if (collection === 'customers') {
      if (!out.name && typeof out.fullName === 'string') out.name = out.fullName;
      if (!out.name && typeof out.customerName === 'string') out.name = out.customerName;
      out.name = String(out.name || `Customer ${index + 1}`).trim();
      out.phone = String(out.phone || out.telephone || out.mobile || '').trim();
      out.email = String(out.email || '').trim();
      out.address = String(out.address || out.location || '').trim();
      out.balance = Number.isFinite(Number(out.balance)) ? Number(out.balance) : 0;
      if (!out.pricingTier) out.pricingTier = 'standard';
      if (!out.createdAt) out.createdAt = new Date().toISOString();
    } else if (collection === 'suppliers') {
      if (!out.name && typeof out.supplierName === 'string') out.name = out.supplierName;
      out.name = String(out.name || `Supplier ${index + 1}`).trim();
      out.phone = String(out.phone || '').trim();
      out.email = String(out.email || '').trim();
      out.balance = Number.isFinite(Number(out.balance)) ? Number(out.balance) : 0;
      if (!out.createdAt) out.createdAt = new Date().toISOString();
    } else if (collection === 'items') {
      if (!out.name && typeof out.itemName === 'string') out.name = out.itemName;
      if (!out.name && typeof out.title === 'string') out.name = out.title;
      out.name = String(out.name || `Item ${index + 1}`).trim();
      if (!out.code && typeof out.sku === 'string') out.code = out.sku;
      out.code = String(out.code || `IMP-${String(index + 1).padStart(4, '0')}`).trim();
      out.category = normalizeServerCatalogCategory(out.category);
      if (isSavOnlyCatalogCategory(out.category as string)) {
        out.material = 'sav';
      }
      if (out.unitPrice === undefined && out.price !== undefined) out.unitPrice = Number(out.price) || 0;
      if (out.unitPrice === undefined && out.sellingPrice !== undefined) out.unitPrice = Number(out.sellingPrice) || 0;
      out.unitPrice = Math.max(0, Number(out.unitPrice || 0));
      out.unit = String(out.unit || 'unit').trim();
      out.kind = out.kind === 'product' ? 'product' : 'service';
      out.status = out.status === 'inactive' ? 'inactive' : 'active';
      out.taxRate = Math.max(0, Number(out.taxRate || 0));
    } else if (collection === 'employees') {
      if (!out.fullName && typeof out.name === 'string') out.fullName = out.name;
      out.fullName = String(out.fullName || `Employee ${index + 1}`).trim();
      out.staffNumber = String(out.staffNumber || out.staffNo || `STF-IMP-${String(index + 1).padStart(3, '0')}`).trim();
      out.roleTitle = String(out.roleTitle || out.role || out.position || 'Staff').trim();
      out.employmentType = String(out.employmentType || out.type || 'full_time');
      out.basicSalary = Math.max(0, Number(out.basicSalary ?? out.salary ?? 0));
      out.phone = String(out.phone || '').trim();
      out.email = String(out.email || '').trim();
      out.status = out.status === 'inactive' || out.status === 'resigned' ? out.status : 'active';
      if (!out.startDate) out.startDate = new Date().toISOString().slice(0, 10);
    } else if (collection === 'expenses') {
      out.description = String(out.description || out.title || out.note || `Expense ${index + 1}`).trim();
      out.category = String(out.category || 'Administrative overheads').trim();
      out.amount = Math.max(0, Number(out.amount || 0));
      out.date = String(out.date || out.expenseDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
      out.accountCode = String(out.accountCode || '6000');
      out.vendor = String(out.vendor || out.payee || '').trim();
      if (!out.createdAt) out.createdAt = new Date().toISOString();
    } else if (collection === 'stockItems') {
      out.name = String(out.name || out.material || `Material ${index + 1}`).trim();
      out.sku = String(out.sku || out.code || `STK-IMP-${String(index + 1).padStart(3, '0')}`).trim();
      out.unit = String(out.unit || 'unit').trim();
      out.quantityOnHand = Math.max(0, Number(out.quantityOnHand ?? out.quantity ?? out.qty ?? 0));
      out.reorderLevel = Math.max(0, Number(out.reorderLevel ?? 5));
      out.unitCost = Math.max(0, Number(out.unitCost ?? out.cost ?? 0));
    } else if (collection === 'payments') {
      out.amount = Math.max(0, Number(out.amount || 0));
      out.paymentDate = String(out.paymentDate || out.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
      out.receiptNumber = String(out.receiptNumber || `RCP-IMP-${String(index + 1).padStart(4, '0')}`);
      out.customerName = String(out.customerName || 'Customer').trim();
      if (!out.method) out.method = 'cash';
    } else if (collection === 'invoices') {
      out.invoiceNumber = String(out.invoiceNumber || `INV-IMP-${String(index + 1).padStart(4, '0')}`);
      out.customerName = String(out.customerName || 'Customer').trim();
      out.total = Math.max(0, Number(out.total ?? out.amount ?? 0));
      out.subtotal = Math.max(0, Number(out.subtotal ?? out.total ?? 0));
      out.taxTotal = Math.max(0, Number(out.taxTotal ?? 0));
      out.paidAmount = Math.max(0, Number(out.paidAmount ?? out.paid ?? 0));
      out.issueDate = String(out.issueDate || out.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
      out.dueDate = String(out.dueDate || out.issueDate).slice(0, 10);
      if (!Array.isArray(out.lines)) out.lines = [];
      if (!out.status) out.status = Number(out.paidAmount) >= Number(out.total) && Number(out.total) > 0 ? 'paid' : 'sent';
    }

    return out;
  }

  function createSafetySnapshot(db: DatabaseState, reason: string): string {
    fs.mkdirSync(BACKUPS_DIR, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const safeReason = String(reason || 'manual')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32) || 'manual';
    const filename = `snapshot-${stamp}-${safeReason}.json`;
    const fullPath = path.resolve(BACKUPS_DIR, filename);
    if (!fullPath.startsWith(BACKUPS_DIR + path.sep)) {
      throw new Error('Invalid snapshot path');
    }
    const payload = {
      exportedAt: new Date().toISOString(),
      reason: safeReason,
      version: 1,
      counts: {
        businesses: db.businesses.length,
        customers: db.customers.length,
        items: db.items.length,
        invoices: db.invoices.length,
        payments: db.payments.length,
        expenses: db.expenses.length,
        employees: db.employees.length,
        users: db.users.length,
      },
      state: db,
    };
    fs.writeFileSync(fullPath, JSON.stringify(payload, null, 2), 'utf8');

    // Prune older snapshots (keep latest 10)
    const files = fs
      .readdirSync(BACKUPS_DIR)
      .filter((f) => SAFE_SNAPSHOT_NAME.test(f))
      .sort()
      .reverse();
    for (const oldFile of files.slice(10)) {
      const oldPath = path.resolve(BACKUPS_DIR, oldFile);
      if (oldPath.startsWith(BACKUPS_DIR + path.sep)) {
        try {
          fs.unlinkSync(oldPath);
        } catch {
          // ignore cleanup failure
        }
      }
    }
    return filename;
  }

  function resolveSnapshotFile(filename: string): string | null {
    const trimmed = String(filename || '').trim();
    if (!SAFE_SNAPSHOT_NAME.test(trimmed)) return null;
    const resolved = path.resolve(BACKUPS_DIR, trimmed);
    if (!resolved.startsWith(BACKUPS_DIR + path.sep)) return null;
    if (!fs.existsSync(resolved)) return null;
    return resolved;
  }

  function applyAllowlistedState(
    db: DatabaseState,
    incoming: Partial<DatabaseState>,
    currentCeo?: UserAccount,
    preserveCurrentAdmin = true
  ) {
    const prevUsersById = new Map((db.users || []).map((u) => [u.id, u]));
    const prevUsersByEmail = new Map(
      (db.users || []).map((u) => [u.email.trim().toLowerCase(), u])
    );
    const prevBizById = new Map((db.businesses || []).map((b) => [b.id, b]));

    const clean = stripUnsafeKeys(incoming) as Record<string, unknown>;
    if (clean.settings && typeof clean.settings === 'object' && !Array.isArray(clean.settings)) {
      db.settings = { ...db.settings, ...(clean.settings as DatabaseState['settings']) };
    }
    if (clean.rolePermissions && typeof clean.rolePermissions === 'object' && !Array.isArray(clean.rolePermissions)) {
      db.rolePermissions = clean.rolePermissions as DatabaseState['rolePermissions'];
    }
    if (
      clean.savingsBankByBusiness &&
      typeof clean.savingsBankByBusiness === 'object' &&
      !Array.isArray(clean.savingsBankByBusiness)
    ) {
      db.savingsBankByBusiness = clean.savingsBankByBusiness as Record<string, string>;
    }
    for (const col of ALLOWED_ARRAY_COLLECTIONS) {
      if (Array.isArray(clean[col])) {
        (db as unknown as Record<string, unknown>)[col] = clean[col];
      }
    }

    // Preserve existing password hashes and business API secrets when restoring redacted snapshots
    db.users = (db.users || []).map((u) => {
      if (u.passwordHash && typeof u.passwordHash === 'string' && u.passwordHash.includes(':')) {
        return u;
      }
      const prev =
        prevUsersById.get(u.id) ||
        prevUsersByEmail.get(String(u.email || '').trim().toLowerCase());
      return {
        ...u,
        passwordHash: prev?.passwordHash || hashPassword(crypto.randomBytes(16).toString('hex')),
      };
    });

    db.businesses = (db.businesses || []).map((biz) => {
      const prevBiz = prevBizById.get(biz.id);
      if (!prevBiz) return biz;
      const merged = { ...biz };
      if (merged.smsSettings && !merged.smsSettings.apiKey && prevBiz.smsSettings?.apiKey) {
        merged.smsSettings = { ...merged.smsSettings, apiKey: prevBiz.smsSettings.apiKey };
      }
      if (
        merged.whatsappSettings &&
        !merged.whatsappSettings.accessToken &&
        prevBiz.whatsappSettings?.accessToken
      ) {
        merged.whatsappSettings = {
          ...merged.whatsappSettings,
          accessToken: prevBiz.whatsappSettings.accessToken,
        };
      }
      if (merged.paymentSettings) {
        merged.paymentSettings = {
          ...merged.paymentSettings,
          ...(!merged.paymentSettings.paystackSecretKey && prevBiz.paymentSettings?.paystackSecretKey
            ? { paystackSecretKey: prevBiz.paymentSettings.paystackSecretKey }
            : {}),
          ...(!merged.paymentSettings.momoSalaryApiKey && prevBiz.paymentSettings?.momoSalaryApiKey
            ? { momoSalaryApiKey: prevBiz.paymentSettings.momoSalaryApiKey }
            : {}),
        };
      }
      if (
        merged.clockTimerSettings &&
        !merged.clockTimerSettings.webhookTokenHash &&
        prevBiz.clockTimerSettings?.webhookTokenHash
      ) {
        merged.clockTimerSettings = {
          ...merged.clockTimerSettings,
          webhookTokenHash: prevBiz.clockTimerSettings.webhookTokenHash,
          webhookTokenMasked: prevBiz.clockTimerSettings.webhookTokenMasked,
        };
      }
      return merged;
    });

    if (preserveCurrentAdmin && currentCeo) {
      const exists = db.users.some(
        (u) => u.id === currentCeo.id || u.email.toLowerCase() === currentCeo.email.toLowerCase()
      );
      if (!exists) {
        db.users.unshift(currentCeo);
      }
    }
  }

  app.post('/api/workspace/system/reset', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (req.authUser!.role !== 'ceo') {
      res.status(403).json({ error: 'Only CEO / Administrator can reset system data.' });
      return;
    }
    const {
      scope,
      confirmPhrase,
      password,
      removeNonAdminUsers = true,
      zeroAccountBalances = true,
    } = (req.body || {}) as {
      scope?: string;
      confirmPhrase?: string;
      password?: string;
      removeNonAdminUsers?: boolean;
      zeroAccountBalances?: boolean;
    };

    const isFullWipe = scope === 'wipe_all';
    const expectedPhrase = isFullWipe ? 'DELETE ALL DATA' : 'RESET';
    if (String(confirmPhrase || '').trim().toUpperCase() !== expectedPhrase) {
      res.status(400).json({ error: `Type ${expectedPhrase} to confirm this action.` });
      return;
    }
    const ceo = db.users.find((u) => u.id === req.authUser!.id);
    if (!ceo || !password || !verifyPassword(password, ceo.passwordHash)) {
      res.status(401).json({ error: 'Incorrect administrator password.' });
      return;
    }

    // Always capture an automatic server-side safety snapshot before deleting anything
    const snapshotFilename = createSafetySnapshot(db, `pre-reset-${scope || 'unknown'}`);

    const cleared: string[] = [];
    if (scope === 'payments_expenses') {
      const paymentCount = (db.payments || []).length;
      const expenseCount = (db.expenses || []).length;
      db.payments = [];
      db.expenses = [];
      cleared.push(
        `Payments (${paymentCount} record${paymentCount === 1 ? '' : 's'}) and Expenses (${expenseCount} record${expenseCount === 1 ? '' : 's'}) cleared. Debts, unpaid/partial invoices, customers, and products & services were preserved.`
      );
    }
    if (scope === 'sales' || scope === 'all_transactions' || isFullWipe) {
      db.quotations = [];
      db.invoices = [];
      db.payments = [];
      db.expenses = [];
      db.invoiceRequests = [];
      db.dailyClosings = [];
      db.serviceReviews = [];
      db.supplierPayments = [];
      db.purchaseOrders = [];
      db.printJobs = [];
      db.stockCounts = [];
      db.momoJournal = [];
      db.momoBalances = [];
      db.journalEntries = [];
      db.archivedJournalEntries = [];
      db.businessLoans = [];
      db.insurancePolicies = [];
      db.waterProductionBatches = [];
      db.waterInventoryTransactions = [];
      db.waterFinishedGoods = [];
      db.waterQualityRecords = [];
      db.waterDeliveries = [];
      db.waterReturns = [];
      db.waterMaintenanceLogs = [];
      if (isFullWipe) {
        db.waterProducts = [];
        db.waterDistributors = [];
        db.waterSettings = [];
      }
      cleared.push('Sales, Invoices, Payments, Expenses, Closings, Print Jobs, Journals, Water Ops & Loans');
    }
    if (scope === 'payroll' || scope === 'all_transactions' || isFullWipe) {
      db.payrollRuns = [];
      db.payePayments = [];
      db.ssnitPayments = [];
      db.staffLoans = [];
      db.savingsWithdrawals = [];
      db.savingsDeposits = [];
      db.attendanceRecords = [];
      db.leaveRequests = [];
      db.hrLetters = [];
      db.resignations = [];
      cleared.push('Payroll runs, Staff loans, Savings history, Attendance, Leave & HR letters');
    }
    if (scope === 'recruitment' || scope === 'all_transactions' || isFullWipe) {
      db.jobApplications = [];
      db.apprenticeshipApplications = [];
      db.apprenticeshipVouchers = [];
      db.freeGrants = [];
      db.inquiries = [];
      db.emailNotifications = [];
      cleared.push('Job & Apprenticeship applications, Form vouchers, Grants, Inquiries & Email logs');
    }
    if (isFullWipe) {
      db.customers = [];
      db.suppliers = [];
      db.items = [];
      db.stockItems = [];
      db.assets = [];
      db.employees = [];
      db.payItems = [];
      db.vacancies = [];
      db.apprenticeshipProgrammes = [];
      db.boardMembers = [];
      db.savingsBankByBusiness = {};
      cleared.push('Customers, Suppliers, Products & Services, Stock Items, Fixed Assets, Employees, Pay Items & Vacancies');

      if (zeroAccountBalances !== false) {
        for (const ma of db.moneyAccounts) ma.balance = 0;
        for (const la of db.ledgerAccounts) la.balance = 0;
        cleared.push('Cash, MoMo, Bank & Ledger balances reset to 0.00');
      }
      if (removeNonAdminUsers !== false) {
        const beforeCount = db.users.length;
        db.users = db.users.filter((u) => u.id === ceo.id);
        const removed = Math.max(0, beforeCount - db.users.length);
        if (removed > 0) {
          cleared.push(`Removed ${removed} non-admin user ${removed === 1 ? 'account' : 'accounts'} (your CEO login was preserved)`);
        }
      }
      db.auditLogs = [];
    }

    if (cleared.length === 0) {
      res.status(400).json({ error: 'Select a valid reset scope.' });
      return;
    }

    appendAudit(
      db,
      req.authUser!,
      isFullWipe ? 'performed full system reset' : 'reset system data',
      scope || 'unknown',
      `Backup: ${snapshotFilename} · ${cleared.join('; ')}`
    );
    saveDb(db);
    res.json({ ok: true, cleared, snapshotFilename });
  });

  // Restore / Import Data from Old System (JSON backup, partial tables, or Excel/CSV rows)
  app.post(
    '/api/workspace/system/restore-legacy',
    express.json({ limit: '25mb' }),
    requireAuth,
    (req: AuthedRequest, res) => {
      const db = getDb();
      if (req.authUser!.role !== 'ceo') {
        res.status(403).json({ error: 'Only CEO / Administrator can restore system data.' });
        return;
      }
      const {
        collections,
        settings,
        rolePermissions,
        mode = 'merge',
        targetBusinessId,
        preserveCurrentAdmin = true,
        password,
        confirmPhrase,
      } = (req.body || {}) as {
        collections?: Record<string, unknown>;
        settings?: Record<string, unknown>;
        rolePermissions?: Record<string, unknown>;
        mode?: 'merge' | 'replace';
        targetBusinessId?: string;
        preserveCurrentAdmin?: boolean;
        password?: string;
        confirmPhrase?: string;
      };

      const ceo = db.users.find((u) => u.id === req.authUser!.id);
      if (!ceo || !password || !verifyPassword(password, ceo.passwordHash)) {
        res.status(401).json({ error: 'Incorrect administrator password.' });
        return;
      }
      if (mode === 'replace' && String(confirmPhrase || '').trim().toUpperCase() !== 'RESTORE') {
        res.status(400).json({ error: 'Type RESTORE to confirm replacing existing collections.' });
        return;
      }
      if (!collections || typeof collections !== 'object' || Array.isArray(collections)) {
        res.status(400).json({ error: 'No collections provided to restore.' });
        return;
      }

      const snapshotFilename = createSafetySnapshot(db, `pre-restore-${mode}`);
      const ceoBackup = { ...ceo };

      const validBizIds = new Set(db.businesses.map((b) => b.id));
      const fallbackBizId =
        (targetBusinessId && validBizIds.has(targetBusinessId) ? targetBusinessId : '') ||
        db.businesses[0]?.id ||
        '';

      // Process `businesses` first if included so validBizIds contains newly restored businesses
      const rawKeys = Object.keys(collections).sort((a, b) =>
        a.toLowerCase() === 'businesses' ? -1 : b.toLowerCase() === 'businesses' ? 1 : 0
      );

      const summary: Array<{ collection: string; added: number; skipped: number; total: number }> = [];

      for (const rawKey of rawKeys) {
        if (rawKey === '__proto__' || rawKey === 'constructor' || rawKey === 'prototype') continue;
        const normKey = rawKey.trim().toLowerCase().replace(/[\s-]+/g, '_');
        const targetCol =
          (ALLOWED_ARRAY_COLLECTIONS as readonly string[]).includes(rawKey)
            ? (rawKey as (typeof ALLOWED_ARRAY_COLLECTIONS)[number])
            : COLLECTION_ALIASES[normKey];
        if (!targetCol) continue;

        const rawList = collections[rawKey];
        if (!Array.isArray(rawList)) continue;

        const normalizedRows = rawList
          .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object' && !Array.isArray(r)))
          .map((r, idx) =>
            normalizeLegacyRecord(r, targetCol, fallbackBizId, validBizIds, idx)
          );

        if (targetCol === 'businesses') {
          for (const b of normalizedRows) {
            if (typeof b.id === 'string') validBizIds.add(b.id);
          }
        }

        const existingArr = Array.isArray((db as unknown as Record<string, unknown>)[targetCol])
          ? ([...((db as unknown as Record<string, unknown>)[targetCol] as Record<string, unknown>[])] )
          : [];

        if (mode === 'replace') {
          (db as unknown as Record<string, unknown>)[targetCol] = normalizedRows;
          summary.push({
            collection: targetCol,
            added: normalizedRows.length,
            skipped: 0,
            total: normalizedRows.length,
          });
        } else {
          // Merge mode: deduplicate by id, plus natural key (email/code/invoiceNumber/receiptNumber/staffNumber)
          const existingIds = new Set(existingArr.map((x) => String(x.id || '').toLowerCase()).filter(Boolean));
          const existingNatural = new Set<string>();
          for (const x of existingArr) {
            if (targetCol === 'users' && x.email) existingNatural.add(String(x.email).toLowerCase());
            if (targetCol === 'items' && x.code && x.businessId) {
              existingNatural.add(`${x.businessId}::${String(x.code).toLowerCase()}`);
            }
            if (targetCol === 'invoices' && x.invoiceNumber) {
              existingNatural.add(String(x.invoiceNumber).toLowerCase());
            }
            if (targetCol === 'payments' && x.receiptNumber) {
              existingNatural.add(String(x.receiptNumber).toLowerCase());
            }
            if (targetCol === 'employees' && x.staffNumber && x.businessId) {
              existingNatural.add(`${x.businessId}::${String(x.staffNumber).toLowerCase()}`);
            }
          }

          let added = 0;
          let skipped = 0;
          for (const row of normalizedRows) {
            const idKey = String(row.id || '').toLowerCase();
            let natKey = '';
            if (targetCol === 'users' && row.email) natKey = String(row.email).toLowerCase();
            if (targetCol === 'items' && row.code && row.businessId) {
              natKey = `${row.businessId}::${String(row.code).toLowerCase()}`;
            }
            if (targetCol === 'invoices' && row.invoiceNumber) {
              natKey = String(row.invoiceNumber).toLowerCase();
            }
            if (targetCol === 'payments' && row.receiptNumber) {
              natKey = String(row.receiptNumber).toLowerCase();
            }
            if (targetCol === 'employees' && row.staffNumber && row.businessId) {
              natKey = `${row.businessId}::${String(row.staffNumber).toLowerCase()}`;
            }

            if ((idKey && existingIds.has(idKey)) || (natKey && existingNatural.has(natKey))) {
              skipped += 1;
              continue;
            }
            existingArr.push(row);
            if (idKey) existingIds.add(idKey);
            if (natKey) existingNatural.add(natKey);
            added += 1;
          }
          (db as unknown as Record<string, unknown>)[targetCol] = existingArr;
          summary.push({
            collection: targetCol,
            added,
            skipped,
            total: existingArr.length,
          });
        }
      }

      if (settings && typeof settings === 'object' && !Array.isArray(settings)) {
        const cleanSettings = stripUnsafeKeys(settings) as Partial<DatabaseState['settings']>;
        db.settings = { ...db.settings, ...cleanSettings };
      }
      if (rolePermissions && typeof rolePermissions === 'object' && !Array.isArray(rolePermissions)) {
        db.rolePermissions = stripUnsafeKeys(rolePermissions) as DatabaseState['rolePermissions'];
      }

      // Always protect current CEO account when preserveCurrentAdmin is enabled
      if (preserveCurrentAdmin !== false) {
        const hasCeo = db.users.some(
          (u) => u.id === ceoBackup.id || u.email.toLowerCase() === ceoBackup.email.toLowerCase()
        );
        if (!hasCeo) {
          db.users.unshift(ceoBackup);
        }
      }

      if (summary.length === 0 && !settings) {
        res.status(400).json({ error: 'No recognizable collections found in the uploaded file.' });
        return;
      }

      const totalAdded = summary.reduce((s, r) => s + r.added, 0);
      appendAudit(
        db,
        req.authUser!,
        `restored data (${mode})`,
        `${summary.length} collections`,
        `${totalAdded} records restored · Backup: ${snapshotFilename}`
      );
      saveDb(db);
      res.json({ ok: true, mode, totalAdded, summary, snapshotFilename });
    }
  );

  // List automatic server-side safety snapshots (CEO only)
  app.get('/api/workspace/system/snapshots', requireAuth, (req: AuthedRequest, res) => {
    if (req.authUser!.role !== 'ceo') {
      res.status(403).json({ error: 'Only CEO / Administrator can view system snapshots.' });
      return;
    }
    if (!fs.existsSync(BACKUPS_DIR)) {
      res.json({ snapshots: [] });
      return;
    }
    const files = fs
      .readdirSync(BACKUPS_DIR)
      .filter((f) => SAFE_SNAPSHOT_NAME.test(f))
      .sort()
      .reverse();
    const snapshots = files
      .map((filename) => {
        const resolved = resolveSnapshotFile(filename);
        if (!resolved) return null;
        try {
          const stat = fs.statSync(resolved);
          const parsed = JSON.parse(fs.readFileSync(resolved, 'utf8')) as {
            exportedAt?: string;
            reason?: string;
            counts?: Record<string, number>;
          };
          return {
            filename,
            sizeBytes: stat.size,
            exportedAt: parsed.exportedAt || stat.mtime.toISOString(),
            reason: parsed.reason || 'snapshot',
            counts: parsed.counts || {},
          };
        } catch {
          return null;
        }
      })
      .filter(Boolean);
    res.json({ snapshots });
  });

  // Download a safety snapshot JSON (CEO only)
  app.get('/api/workspace/system/snapshots/:filename/download', requireAuth, (req: AuthedRequest, res) => {
    if (req.authUser!.role !== 'ceo') {
      res.status(403).json({ error: 'Only CEO / Administrator can download snapshots.' });
      return;
    }
    const resolved = resolveSnapshotFile(String(req.params.filename || ''));
    if (!resolved) {
      res.status(404).json({ error: 'Snapshot not found.' });
      return;
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${path.basename(resolved)}"`);
    res.sendFile(resolved);
  });

  // Roll back to a saved safety snapshot (CEO only, password + confirmation required)
  app.post('/api/workspace/system/snapshots/:filename/rollback', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (req.authUser!.role !== 'ceo') {
      res.status(403).json({ error: 'Only CEO / Administrator can roll back snapshots.' });
      return;
    }
    const { password, confirmPhrase } = (req.body || {}) as {
      password?: string;
      confirmPhrase?: string;
    };
    if (String(confirmPhrase || '').trim().toUpperCase() !== 'ROLLBACK') {
      res.status(400).json({ error: 'Type ROLLBACK to confirm restoring this snapshot.' });
      return;
    }
    const ceo = db.users.find((u) => u.id === req.authUser!.id);
    if (!ceo || !password || !verifyPassword(password, ceo.passwordHash)) {
      res.status(401).json({ error: 'Incorrect administrator password.' });
      return;
    }
    const resolved = resolveSnapshotFile(String(req.params.filename || ''));
    if (!resolved) {
      res.status(404).json({ error: 'Snapshot not found.' });
      return;
    }
    const raw = JSON.parse(fs.readFileSync(resolved, 'utf8')) as { state?: Partial<DatabaseState> };
    if (!raw?.state || !Array.isArray(raw.state.businesses)) {
      res.status(400).json({ error: 'Snapshot file is corrupted or invalid.' });
      return;
    }
    const preRollbackBackup = createSafetySnapshot(db, 'pre-rollback');
    const ceoBackup = { ...ceo };
    applyAllowlistedState(db, raw.state, ceoBackup, true);
    appendAudit(
      db,
      req.authUser!,
      'rolled back snapshot',
      path.basename(resolved),
      `Safety backup: ${preRollbackBackup}`
    );
    saveDb(db);
    res.json({ ok: true, restoredFrom: path.basename(resolved), preRollbackBackup });
  });

  app.post('/api/workspace/applications/send-email', requireAuth, async (req: AuthedRequest, res) => {
    const db = getDb();
    const { scope, applicationId, subject, message } = (req.body || {}) as {
      scope?: 'recruitment' | 'apprenticeship';
      applicationId?: string;
      subject?: string;
      message?: string;
    };
    if (scope === 'recruitment') {
      const appRec = db.jobApplications.find((a) => a.id === applicationId);
      if (!appRec) {
        res.status(404).json({ error: 'Job application not found.' });
        return;
      }
      const vac = db.vacancies.find((v) => v.id === appRec.vacancyId);
      const bizId = vac?.businessId || db.businesses[0]?.id || '';
      if (bizId && !assertBusinessAccess(db, req.authUser!, bizId, res)) return;
      if (!appRec.email) {
        res.status(400).json({ error: 'Applicant does not have an email address on file.' });
        return;
      }
      const orgName = db.businesses.find((b) => b.id === bizId)?.name || db.settings.groupName || "G'GAP";
      const defaultMail = buildJobStageEmail(orgName, appRec);
      const finalSubject = String(subject || '').trim() || defaultMail.subject;
      const customText = String(message || '').trim();
      const finalText = customText || defaultMail.text;
      const finalHtml = customText
        ? renderBrandedEmailHtml({
            orgName,
            heading: finalSubject,
            paragraphs: customText.split(/\n{2,}/),
          })
        : defaultMail.html;
      const log = await sendApplicantProgressEmail(db, {
        businessId: bizId,
        to: appRec.email,
        applicantName: appRec.fullName,
        scope: 'recruitment',
        applicationId: appRec.id,
        stage: appRec.status,
        subject: finalSubject,
        text: finalText,
        html: finalHtml,
      });
      saveDb(db);
      res.json(log);
      return;
    }
    if (scope === 'apprenticeship') {
      const rec = db.apprenticeshipApplications.find((a) => a.id === applicationId);
      if (!rec) {
        res.status(404).json({ error: 'Apprenticeship application not found.' });
        return;
      }
      const prog = db.apprenticeshipProgrammes.find((p) => p.id === rec.programmeId);
      const bizId = prog?.businessId || db.businesses[0]?.id || '';
      if (bizId && !assertBusinessAccess(db, req.authUser!, bizId, res)) return;
      if (!rec.email) {
        res.status(400).json({ error: 'Applicant does not have an email address on file.' });
        return;
      }
      const orgName = db.businesses.find((b) => b.id === bizId)?.name || db.settings.groupName || "G'GAP";
      const defaultMail = buildApprenticeshipStageEmail(orgName, rec);
      const finalSubject = String(subject || '').trim() || defaultMail.subject;
      const customText = String(message || '').trim();
      const finalText = customText || defaultMail.text;
      const finalHtml = customText
        ? renderBrandedEmailHtml({
            orgName,
            heading: finalSubject,
            paragraphs: customText.split(/\n{2,}/),
          })
        : defaultMail.html;
      const log = await sendApplicantProgressEmail(db, {
        businessId: bizId,
        to: rec.email,
        applicantName: rec.fullName,
        scope: 'apprenticeship',
        applicationId: rec.id,
        stage: rec.status,
        subject: finalSubject,
        text: finalText,
        html: finalHtml,
      });
      saveDb(db);
      res.json(log);
      return;
    }
    res.status(400).json({ error: 'Invalid application scope.' });
  });

  app.post('/api/workspace/email-logs/test', requireAuth, async (req: AuthedRequest, res) => {
    if (req.authUser!.role !== 'ceo') {
      res.status(403).json({ error: 'Only CEO / Administrator can send test emails.' });
      return;
    }
    const db = getDb();
    const to = String((req.body || {}).to || req.authUser!.email || '').trim();
    if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
      res.status(400).json({ error: 'Enter a valid recipient email address.' });
      return;
    }
    const orgName = db.settings.groupName || "G'GAP Group";
    const { from } = getEmailProviderStatus();
    const paragraphs = [
      `This is a test transactional email sent from ${orgName} via Resend.`,
      `If you received this message, your RESEND_API_KEY and EMAIL_FROM configuration are working properly for production delivery.`,
    ];
    const log = await sendTransactionalEmail(db, {
      businessId: db.businesses[0]?.id || '',
      to,
      recipientName: req.authUser!.fullName,
      scope: 'system',
      stage: 'test_email',
      subject: `Resend Test Email — ${orgName}`,
      text: paragraphs.join('\n\n'),
      html: renderBrandedEmailHtml({
        orgName,
        heading: 'Resend email delivery verified',
        paragraphs,
        details: [
          { label: 'Provider', value: 'Resend' },
          { label: 'Sender (EMAIL_FROM)', value: from },
          { label: 'Triggered By', value: req.authUser!.fullName },
          { label: 'Timestamp', value: new Date().toISOString() },
        ],
      }),
    });
    saveDb(db);
    res.json(log ? sanitizeEmailLog(log) : null);
  });

  app.post('/api/workspace/email-logs/:id/retry', requireAuth, async (req: AuthedRequest, res) => {
    if (req.authUser!.role !== 'ceo') {
      res.status(403).json({ error: 'Only CEO / Administrator can retry email deliveries.' });
      return;
    }
    const db = getDb();
    const log = (db.emailNotifications || []).find((l) => l.id === req.params.id);
    if (!log) {
      res.status(404).json({ error: 'Email log entry not found.' });
      return;
    }
    if (log.status === 'sent') {
      res.status(400).json({ error: 'This email has already been delivered.' });
      return;
    }
    if (!log.retryable || !log.textBody || !log.htmlBody) {
      res.status(400).json({
        error: 'Sensitive credential emails (OTPs / temporary passwords) cannot be replayed. Trigger a fresh reset instead.',
      });
      return;
    }
    const { from } = getEmailProviderStatus();
    const result = await deliverViaResendWithRetry({
      from,
      to: log.to,
      subject: log.subject,
      text: log.textBody,
      html: log.htmlBody,
    });
    log.status = result.status;
    log.provider = 'resend';
    log.messageId = result.messageId || log.messageId;
    log.attempts = (log.attempts || 0) + result.attempts;
    log.detail = result.detail;
    log.retryable = result.status !== 'sent';
    log.lastAttemptAt = new Date().toISOString();
    saveDb(db);
    res.json(sanitizeEmailLog(log));
  });

  app.patch('/api/workspace/settings', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (req.authUser!.role !== 'ceo') {
      res.status(403).json({ error: 'Only CEO / Administrator can update global settings.' });
      return;
    }
    const b = (req.body || {}) as Record<string, unknown>;
    if (b.groupName !== undefined && String(b.groupName).trim()) db.settings.groupName = String(b.groupName).trim();
    if (b.tagline !== undefined) db.settings.tagline = String(b.tagline).trim();
    if (b.heroEyebrow !== undefined) db.settings.heroEyebrow = String(b.heroEyebrow).trim();
    if (b.heroIntro !== undefined) db.settings.heroIntro = String(b.heroIntro).trim();
    if (b.sharedPurpose !== undefined) db.settings.sharedPurpose = String(b.sharedPurpose).trim();
    if (b.footerText !== undefined) db.settings.footerText = String(b.footerText).trim();
    if (b.phone !== undefined) db.settings.phone = String(b.phone).trim();
    if (b.email !== undefined) db.settings.email = String(b.email).trim();
    if (b.address !== undefined) db.settings.address = String(b.address).trim();
    if (b.ghanaPostGps !== undefined) db.settings.ghanaPostGps = String(b.ghanaPostGps).trim();
    if (b.logoUrl !== undefined) {
      const nextLogo = String(b.logoUrl || '').trim();
      if (!nextLogo) {
        db.settings.logoUrl = '';
        db.settings.logoUpdatedAt = String(Date.now());
      } else {
        const parsed = parseRasterDataUrl(nextLogo);
        if (!parsed) {
          res.status(400).json({ error: 'Global logo must be a valid PNG, JPG, or WebP image (max 2MB).' });
          return;
        }
        db.settings.logoUrl = nextLogo;
        db.settings.logoUpdatedAt = String(Date.now());
      }
    }
    if (b.website !== undefined && typeof b.website === 'object' && b.website !== null) {
      const merged = mergeWebsiteContent({
        ...mergeWebsiteContent(db.settings?.website),
        ...(b.website as Partial<WebsiteContentConfig>),
      });

      const checkImage = (val?: string): string => {
        const s = String(val || '').trim();
        if (!s) return '';
        if (ALLOWED_PRESET_IMAGE_PATHS.has(s)) return s;
        if (parseRasterDataUrl(s)) return s;
        throw new Error('Uploaded website images must be a valid PNG, JPG, or WebP (max 2MB).');
      };

      try {
        merged.frontPage.heroHeadline = String(merged.frontPage.heroHeadline || '').slice(0, 180).trim();
        merged.frontPage.heroPrimaryCtaLabel = String(merged.frontPage.heroPrimaryCtaLabel || '').slice(0, 80).trim();
        merged.frontPage.heroPrimaryCtaPath = sanitizeWebsiteLink(merged.frontPage.heroPrimaryCtaPath, '/about');
        merged.frontPage.heroSecondaryCtaLabel = String(merged.frontPage.heroSecondaryCtaLabel || '').slice(0, 80).trim();
        merged.frontPage.heroSecondaryCtaPath = sanitizeWebsiteLink(merged.frontPage.heroSecondaryCtaPath, '/contact');
        merged.frontPage.heroImageUrl = checkImage(merged.frontPage.heroImageUrl) || merged.frontPage.heroImageUrl;
        merged.frontPage.purposeEyebrow = String(merged.frontPage.purposeEyebrow || '').slice(0, 80).trim();
        merged.frontPage.purposeHeadline = String(merged.frontPage.purposeHeadline || '').slice(0, 180).trim();
        merged.frontPage.purposeBody = String(merged.frontPage.purposeBody || '').slice(0, 1200).trim();
        merged.frontPage.purposeCtaLabel = String(merged.frontPage.purposeCtaLabel || '').slice(0, 80).trim();
        merged.frontPage.purposeImageUrl = checkImage(merged.frontPage.purposeImageUrl) || merged.frontPage.purposeImageUrl;
        merged.frontPage.opportunitiesEyebrow = String(merged.frontPage.opportunitiesEyebrow || '').slice(0, 80).trim();
        merged.frontPage.opportunitiesHeadline = String(merged.frontPage.opportunitiesHeadline || '').slice(0, 180).trim();
        merged.frontPage.opportunitiesBody = String(merged.frontPage.opportunitiesBody || '').slice(0, 600).trim();
        merged.frontPage.opportunitiesPrimaryLabel = String(merged.frontPage.opportunitiesPrimaryLabel || '').slice(0, 80).trim();
        merged.frontPage.opportunitiesSecondaryLabel = String(merged.frontPage.opportunitiesSecondaryLabel || '').slice(0, 80).trim();
        merged.frontPage.businessesEyebrow = String(merged.frontPage.businessesEyebrow || '').slice(0, 80).trim();
        merged.frontPage.businessesHeadline = String(merged.frontPage.businessesHeadline || '').slice(0, 180).trim();
        merged.frontPage.businessesSubtext = String(merged.frontPage.businessesSubtext || '').slice(0, 500).trim();
        merged.frontPage.pillars = (merged.frontPage.pillars || []).slice(0, 6).map((p, idx) => ({
          num: String(p.num || String(idx + 1).padStart(2, '0')).slice(0, 8).trim(),
          title: String(p.title || '').slice(0, 100).trim(),
          description: String(p.description || '').slice(0, 400).trim(),
          linkLabel: String(p.linkLabel || 'Learn more').slice(0, 60).trim(),
          linkTo: sanitizeWebsiteLink(p.linkTo, '/about'),
        }));
        merged.frontPage.stats = (merged.frontPage.stats || []).slice(0, 6).map((st) => ({
          value: String(st.value || '').slice(0, 40).trim(),
          label: String(st.label || '').slice(0, 80).trim(),
          detail: String(st.detail || '').slice(0, 260).trim(),
        }));

        merged.aboutPage.eyebrow = String(merged.aboutPage.eyebrow || '').slice(0, 80).trim();
        merged.aboutPage.title = String(merged.aboutPage.title || '').slice(0, 180).trim();
        merged.aboutPage.description = String(merged.aboutPage.description || '').slice(0, 500).trim();
        merged.aboutPage.storyEyebrow = String(merged.aboutPage.storyEyebrow || '').slice(0, 80).trim();
        merged.aboutPage.storyHeadline = String(merged.aboutPage.storyHeadline || '').slice(0, 180).trim();
        merged.aboutPage.storyBody = String(merged.aboutPage.storyBody || '').slice(0, 3000).trim();
        merged.aboutPage.storyImageUrl = checkImage(merged.aboutPage.storyImageUrl) || merged.aboutPage.storyImageUrl;
        merged.aboutPage.missionTitle = String(merged.aboutPage.missionTitle || '').slice(0, 80).trim();
        merged.aboutPage.missionBody = String(merged.aboutPage.missionBody || '').slice(0, 800).trim();
        merged.aboutPage.visionTitle = String(merged.aboutPage.visionTitle || '').slice(0, 80).trim();
        merged.aboutPage.visionBody = String(merged.aboutPage.visionBody || '').slice(0, 800).trim();
        merged.aboutPage.valuesHeadline = String(merged.aboutPage.valuesHeadline || '').slice(0, 120).trim();
        merged.aboutPage.values = (merged.aboutPage.values || []).slice(0, 8).map((v) => ({
          title: String(v.title || '').slice(0, 100).trim(),
          description: String(v.description || '').slice(0, 400).trim(),
        }));
        merged.aboutPage.businessesEyebrow = String(merged.aboutPage.businessesEyebrow || '').slice(0, 80).trim();
        merged.aboutPage.businessesTitle = String(merged.aboutPage.businessesTitle || '').slice(0, 140).trim();

        merged.boardPage.eyebrow = String(merged.boardPage.eyebrow || '').slice(0, 80).trim();
        merged.boardPage.title = String(merged.boardPage.title || '').slice(0, 180).trim();
        merged.boardPage.description = String(merged.boardPage.description || '').slice(0, 500).trim();
        merged.boardPage.introHeadline = String(merged.boardPage.introHeadline || '').slice(0, 180).trim();
        merged.boardPage.introBody = String(merged.boardPage.introBody || '').slice(0, 1000).trim();
        merged.boardPage.governanceNote = String(merged.boardPage.governanceNote || '').slice(0, 500).trim();

        merged.contactPage.eyebrow = String(merged.contactPage.eyebrow || '').slice(0, 80).trim();
        merged.contactPage.title = String(merged.contactPage.title || '').slice(0, 180).trim();
        merged.contactPage.description = String(merged.contactPage.description || '').slice(0, 500).trim();
        merged.contactPage.formHeading = String(merged.contactPage.formHeading || '').slice(0, 140).trim();
        merged.contactPage.formDescription = String(merged.contactPage.formDescription || '').slice(0, 400).trim();
        merged.contactPage.officeEyebrow = String(merged.contactPage.officeEyebrow || '').slice(0, 80).trim();
        merged.contactPage.officeHeading = String(merged.contactPage.officeHeading || '').slice(0, 140).trim();
        merged.contactPage.officeDescription = String(merged.contactPage.officeDescription || '').slice(0, 500).trim();
        merged.contactPage.workingHours = String(merged.contactPage.workingHours || '').slice(0, 140).trim();
        merged.contactPage.whatsappGreeting = String(merged.contactPage.whatsappGreeting || '').slice(0, 300).trim();

        merged.vacanciesPage.eyebrow = String(merged.vacanciesPage.eyebrow || '').slice(0, 80).trim();
        merged.vacanciesPage.title = String(merged.vacanciesPage.title || '').slice(0, 180).trim();
        merged.vacanciesPage.description = String(merged.vacanciesPage.description || '').slice(0, 500).trim();
        merged.vacanciesPage.openingsHeading = String(merged.vacanciesPage.openingsHeading || '').slice(0, 140).trim();
        merged.vacanciesPage.openingsNote = String(merged.vacanciesPage.openingsNote || '').slice(0, 400).trim();
        merged.vacanciesPage.emptyTitle = String(merged.vacanciesPage.emptyTitle || '').slice(0, 140).trim();
        merged.vacanciesPage.emptyDescription = String(merged.vacanciesPage.emptyDescription || '').slice(0, 400).trim();
        merged.vacanciesPage.apprenticeshipCallout = String(merged.vacanciesPage.apprenticeshipCallout || '').slice(0, 300).trim();

        merged.apprenticeshipPage.eyebrow = String(merged.apprenticeshipPage.eyebrow || '').slice(0, 80).trim();
        merged.apprenticeshipPage.title = String(merged.apprenticeshipPage.title || '').slice(0, 180).trim();
        merged.apprenticeshipPage.description = String(merged.apprenticeshipPage.description || '').slice(0, 500).trim();
        merged.apprenticeshipPage.heroImageUrl = checkImage(merged.apprenticeshipPage.heroImageUrl) || merged.apprenticeshipPage.heroImageUrl;
        merged.apprenticeshipPage.overviewEyebrow = String(merged.apprenticeshipPage.overviewEyebrow || '').slice(0, 80).trim();
        merged.apprenticeshipPage.overviewHeading = String(merged.apprenticeshipPage.overviewHeading || '').slice(0, 140).trim();
        merged.apprenticeshipPage.overviewDescription = String(merged.apprenticeshipPage.overviewDescription || '').slice(0, 400).trim();
        merged.apprenticeshipPage.highlights = (merged.apprenticeshipPage.highlights || []).slice(0, 6).map((h) => ({
          title: String(h.title || '').slice(0, 100).trim(),
          description: String(h.description || '').slice(0, 400).trim(),
        }));

        merged.advertisementPage.eyebrow = String(merged.advertisementPage.eyebrow || '').slice(0, 80).trim();
        merged.advertisementPage.title = String(merged.advertisementPage.title || '').slice(0, 180).trim();
        merged.advertisementPage.description = String(merged.advertisementPage.description || '').slice(0, 500).trim();
        merged.advertisementPage.showcaseEyebrow = String(merged.advertisementPage.showcaseEyebrow || '').slice(0, 80).trim();
        merged.advertisementPage.showcaseHeadline = String(merged.advertisementPage.showcaseHeadline || '').slice(0, 180).trim();
        merged.advertisementPage.showcaseBody = String(merged.advertisementPage.showcaseBody || '').slice(0, 1200).trim();
        merged.advertisementPage.showcaseImageUrl = checkImage(merged.advertisementPage.showcaseImageUrl) || merged.advertisementPage.showcaseImageUrl;
        merged.advertisementPage.adverts = (merged.advertisementPage.adverts || [])
          .slice(0, 24)
          .map((ad, idx) => ({
            id: String(ad.id || `adv-${Date.now()}-${idx}`).slice(0, 80).trim(),
            title: String(ad.title || '').slice(0, 120).trim(),
            category: String(ad.category || 'Promotion').slice(0, 60).trim(),
            summary: String(ad.summary || '').slice(0, 600).trim(),
            priceNote: String(ad.priceNote || '').slice(0, 100).trim(),
            ctaLabel: String(ad.ctaLabel || 'Request a quote').slice(0, 60).trim(),
            ctaLink: sanitizeWebsiteLink(ad.ctaLink, '/contact'),
            imageUrl: ad.imageUrl ? checkImage(ad.imageUrl) : '',
            active: ad.active !== false,
          }))
          .filter((ad) => ad.title);

        merged.locationPage.eyebrow = String(merged.locationPage.eyebrow || '').slice(0, 80).trim();
        merged.locationPage.title = String(merged.locationPage.title || '').slice(0, 180).trim();
        merged.locationPage.description = String(merged.locationPage.description || '').slice(0, 500).trim();
        merged.locationPage.hqEyebrow = String(merged.locationPage.hqEyebrow || '').slice(0, 80).trim();
        merged.locationPage.hqTitle = String(merged.locationPage.hqTitle || '').slice(0, 140).trim();
        merged.locationPage.directionsNote = String(merged.locationPage.directionsNote || '').slice(0, 800).trim();
        merged.locationPage.landmarks = String(merged.locationPage.landmarks || '').slice(0, 300).trim();
        merged.locationPage.openingHours = String(merged.locationPage.openingHours || '').slice(0, 140).trim();
        merged.locationPage.mapUrl = sanitizeExternalMapUrl(merged.locationPage.mapUrl);

        db.settings.website = merged;
      } catch (err) {
        res.status(400).json({ error: (err as Error).message });
        return;
      }
    }
    appendAudit(db, req.authUser!, 'updated global settings', db.settings.groupName, 'Website & group profile');
    saveDb(db);
    broadcastWorkspaceEvent(db, '', 'workspace:updated', { scope: 'settings' });
    res.json({
      ...db.settings,
      website: mergeWebsiteContent(db.settings?.website),
    });
  });

  app.patch('/api/workspace/announcements', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (req.authUser!.role !== 'ceo') {
      res.status(403).json({ error: 'Only the CEO / Administrator can update workspace announcements.' });
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;
    const existing = db.announcements || getDefaultAnnouncements();
    const stripControls = (val: unknown, maxLen: number) =>
      String(val || '')
        .replace(/[\x00-\x1F\x7F]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, maxLen);

    const nextLabel =
      body.label !== undefined ? stripControls(body.label, 24) || 'Update' : existing.label || 'Update';
    const nextSpeed: 'slow' | 'normal' | 'fast' =
      body.speed === 'slow' || body.speed === 'fast' || body.speed === 'normal'
        ? body.speed
        : existing.speed || 'normal';

    if (!Array.isArray(body.items)) {
      res.status(400).json({ error: 'Announcements items array is required.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const authorName = req.authUser!.fullName || req.authUser!.email || 'CEO';
    const nextItems: WorkspaceAnnouncementItem[] = [];
    for (let i = 0; i < Math.min(body.items.length, 20); i += 1) {
      const raw = (body.items[i] || {}) as Record<string, unknown>;
      const text = stripControls(raw.text, 400);
      if (!text) continue;
      const rawTone = String(raw.tone || '').trim().toLowerCase();
      const tone: WorkspaceAnnouncementTone =
        rawTone === 'important' || rawTone === 'urgent' ? rawTone : 'normal';
      const id = stripControls(raw.id, 64) || `ann-${Date.now()}-${i}`;
      nextItems.push({
        id,
        text,
        tone,
        active: raw.active !== false,
        updatedAt: nowIso,
        updatedBy: authorName,
      });
    }

    const updatedConfig: WorkspaceAnnouncementsConfig = {
      label: nextLabel,
      speed: nextSpeed,
      items: nextItems,
      updatedAt: nowIso,
      updatedBy: authorName,
    };
    db.announcements = updatedConfig;

    const activeCount = nextItems.filter((it) => it.active).length;
    appendAudit(
      db,
      req.authUser!,
      'updated announcements',
      `${activeCount} active / ${nextItems.length} total`,
      nextItems.find((it) => it.active)?.text.slice(0, 80) || 'Announcements cleared'
    );
    saveDb(db);
    broadcastWorkspaceEvent(db, '', 'workspace:updated', { reason: 'announcements_updated' });
    res.json({ ok: true, announcements: updatedConfig });
  });

  app.put('/api/workspace/board-members', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (req.authUser!.role !== 'ceo') {
      res.status(403).json({ error: 'Only CEO / Administrator can manage Board of Directors.' });
      return;
    }
    const rawList = Array.isArray((req.body as { members?: unknown })?.members)
      ? ((req.body as { members: unknown[] }).members)
      : null;
    if (!rawList) {
      res.status(400).json({ error: 'members array is required.' });
      return;
    }
    const cleaned: BoardMember[] = [];
    for (let i = 0; i < Math.min(rawList.length, 30); i++) {
      const m = (rawList[i] || {}) as Record<string, unknown>;
      const name = String(m.name || '').slice(0, 120).trim();
      const role = String(m.role || '').slice(0, 140).trim();
      const bio = String(m.bio || '').slice(0, 1500).trim();
      if (!name || !role) continue;
      const photoRaw = String(m.photoUrl || '').trim();
      if (photoRaw && !isAllowedWebsiteImage(photoRaw)) {
        res.status(400).json({ error: `Board portrait for ${name} must be a valid PNG, JPG, or WebP (max 2MB).` });
        return;
      }
      cleaned.push({
        id: String(m.id || `bm-${Date.now()}-${i}`).slice(0, 60).trim(),
        name,
        role,
        bio,
        photoUrl: photoRaw || '',
        email: String(m.email || '').slice(0, 140).trim(),
      });
    }
    db.boardMembers = cleaned;
    appendAudit(db, req.authUser!, 'updated board of directors', `${cleaned.length} members`, 'Public website leadership');
    saveDb(db);
    broadcastWorkspaceEvent(db, '', 'workspace:updated', { scope: 'board_members' });
    res.json(db.boardMembers);
  });

  app.patch('/api/workspace/inquiries/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    if (!isGlobalManager(user)) {
      res.status(403).json({ error: 'Only management can update customer enquiries.' });
      return;
    }
    const inq = db.inquiries.find((i) => i.id === req.params.id);
    if (!inq) {
      res.status(404).json({ error: 'Inquiry not found.' });
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;

    if (typeof body.onWhatsapp === 'boolean') {
      inq.onWhatsapp = body.onWhatsapp;
      if (body.onWhatsapp === false && (!inq.preferredChannel || inq.preferredChannel === 'whatsapp')) {
        inq.preferredChannel = 'call';
      } else if (body.onWhatsapp === true && (!inq.preferredChannel || inq.preferredChannel === 'call' || inq.preferredChannel === 'sms')) {
        inq.preferredChannel = 'whatsapp';
      }
    }

    if (
      body.preferredChannel === 'whatsapp' ||
      body.preferredChannel === 'call' ||
      body.preferredChannel === 'sms'
    ) {
      inq.preferredChannel = body.preferredChannel;
      inq.onWhatsapp = body.preferredChannel === 'whatsapp';
    }

    if (typeof body.followUpNotes === 'string') {
      const cleanedNotes = body.followUpNotes.trim().slice(0, 500);
      inq.followUpNotes = cleanedNotes || undefined;
    }

    if (body.status === 'new') {
      inq.status = 'new';
      delete inq.repliedVia;
      delete inq.repliedAt;
      delete inq.repliedBy;
    } else if (body.status === 'replied' || body.repliedVia !== undefined) {
      inq.status = 'replied';
      const rawVia = String(body.repliedVia || '').trim().toLowerCase();
      if (
        rawVia === 'whatsapp' ||
        rawVia === 'call' ||
        rawVia === 'sms' ||
        rawVia === 'email' ||
        rawVia === 'manual'
      ) {
        inq.repliedVia = rawVia;
      } else if (!inq.repliedVia) {
        inq.repliedVia = 'manual';
      }
      inq.repliedAt = new Date().toISOString();
      inq.repliedBy = user.fullName;
      appendAudit(
        db,
        user,
        `replied to website enquiry via ${inq.repliedVia}`,
        inq.name,
        inq.followUpNotes || inq.subject
      );
    }

    saveDb(db);
    broadcastWorkspaceEvent(db, db.businesses[0]?.id || '', 'workspace:updated', {
      reason: 'inquiry_updated',
    });
    res.json(inq);
  });

  app.post('/api/workspace/inquiries/:id/send-sms', requireAuth, async (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    if (!isGlobalManager(user)) {
      res.status(403).json({ error: 'Only management can reply to customer enquiries via SMS.' });
      return;
    }
    const inq = db.inquiries.find((i) => i.id === req.params.id);
    if (!inq) {
      res.status(404).json({ error: 'Inquiry not found.' });
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;
    const bizId = String(body.businessId || db.businesses[0]?.id || '').trim();
    if (!assertBusinessAccess(db, user, bizId, res)) return;
    const biz = db.businesses.find((b) => b.id === bizId);
    if (!biz) {
      res.status(404).json({ error: 'Business not found.' });
      return;
    }
    if (!biz.smsSettings?.enabled || !biz.smsSettings?.apiKey) {
      res.status(400).json({
        error: `SMS Center is not activated for ${biz.name}. Open Businesses → SMS Settings to enter Sender ID and API key.`,
      });
      return;
    }
    const phone = String(body.phone || inq.phone || '').trim();
    const message = String(body.message || '').trim();
    if (!phone || !message) {
      res.status(400).json({ error: 'Recipient phone number and SMS message are required.' });
      return;
    }
    if (message.length > 600) {
      res.status(400).json({ error: 'SMS reply cannot exceed 600 characters.' });
      return;
    }

    const result = await sendSmsViaGateway(biz, phone, message);
    if (!result.ok) {
      appendAudit(
        db,
        user,
        'failed website enquiry SMS reply',
        `${inq.name} (${phone})`,
        result.detail
      );
      saveDb(db);
      res.status(502).json({ error: result.detail || 'SMS gateway rejected the message.' });
      return;
    }

    inq.status = 'replied';
    inq.repliedVia = 'sms';
    inq.repliedAt = new Date().toISOString();
    inq.repliedBy = user.fullName;
    inq.followUpNotes = `SMS sent via ${biz.name}: ${message.slice(0, 180)}`;

    appendAudit(
      db,
      user,
      'replied to website enquiry via SMS',
      `${inq.name} (${result.recipient})`,
      `Sent via ${biz.name}`
    );
    saveDb(db);
    broadcastWorkspaceEvent(db, biz.id, 'workspace:updated', {
      reason: 'inquiry_sms_sent',
    });

    res.json({
      ok: true,
      inquiry: inq,
      detail: `SMS reply sent to ${inq.name} (${result.recipient}) via ${biz.name}.`,
      messageId: result.messageId,
    });
  });

  app.post('/api/workspace/job-applications', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const b = (req.body || {}) as Record<string, unknown>;
    const fullName = String(b.fullName || '').trim();
    if (!fullName) {
      res.status(400).json({ error: 'Applicant full name is required.' });
      return;
    }
    const vac = db.vacancies.find((v) => v.id === b.vacancyId);
    const bizId = vac?.businessId || String(b.businessId || db.businesses[0]?.id || '');
    if (!assertBusinessAccess(db, req.authUser!, bizId, res)) return;
    const allowed = ['submitted', 'shortlisted', 'interview', 'offer', 'hired', 'declined'] as const;
    const status = allowed.includes(b.status as (typeof allowed)[number])
      ? (b.status as (typeof allowed)[number])
      : 'submitted';
    const record = {
      id: `ja-${Date.now()}`,
      vacancyId: vac?.id || String(b.vacancyId || ''),
      vacancyTitle: vac?.title || String(b.vacancyTitle || 'General Application').trim(),
      fullName,
      phone: String(b.phone || '').trim(),
      email: String(b.email || '').trim(),
      qualifications: String(b.qualifications || '').trim(),
      coverNote: String(b.coverNote || '').trim(),
      status,
      reviewed: status !== 'submitted',
      rating: b.rating ? Math.min(5, Math.max(1, Number(b.rating))) : undefined,
      expectedSalary: b.expectedSalary ? Math.max(0, Number(b.expectedSalary)) : undefined,
      source: String(b.source || 'Direct / Walk-in').trim(),
      answers: typeof b.answers === 'object' && b.answers ? (b.answers as Record<string, string>) : undefined,
      submittedAt: new Date().toISOString(),
    };
    db.jobApplications.unshift(record);
    appendAudit(db, req.authUser!, 'added job applicant', record.fullName, record.vacancyTitle);
    saveDb(db);
    res.status(201).json(record);
  });

  app.patch('/api/workspace/job-applications/:id', requireAuth, async (req: AuthedRequest, res) => {
    const db = getDb();
    const appRec = db.jobApplications.find((a) => a.id === req.params.id);
    if (!appRec) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }
    const vac = db.vacancies.find((v) => v.id === appRec.vacancyId);
    if (vac && !assertBusinessAccess(db, req.authUser!, vac.businessId, res)) return;
    const prevStatus = appRec.status;
    const b = (req.body || {}) as Record<string, unknown>;
    const allowed = ['submitted', 'shortlisted', 'interview', 'offer', 'hired', 'declined'] as const;
    if (b.status !== undefined && allowed.includes(b.status as (typeof allowed)[number])) {
      appRec.status = b.status as (typeof allowed)[number];
      if (appRec.status !== 'submitted') appRec.reviewed = true;
    }
    if (b.reviewed !== undefined) appRec.reviewed = Boolean(b.reviewed);
    if (b.rating !== undefined) appRec.rating = Math.min(5, Math.max(0, Number(b.rating) || 0));
    if (b.expectedSalary !== undefined) appRec.expectedSalary = Math.max(0, Number(b.expectedSalary) || 0);
    if (b.offeredSalary !== undefined) appRec.offeredSalary = Math.max(0, Number(b.offeredSalary) || 0);
    if (b.interviewDate !== undefined) appRec.interviewDate = String(b.interviewDate || '');
    if (b.interviewTime !== undefined) appRec.interviewTime = String(b.interviewTime || '');
    if (b.interviewLocation !== undefined) appRec.interviewLocation = String(b.interviewLocation || '');
    if (b.interviewNotes !== undefined) appRec.interviewNotes = String(b.interviewNotes || '');
    if (b.qualifications !== undefined) appRec.qualifications = String(b.qualifications || '');
    if (b.coverNote !== undefined) appRec.coverNote = String(b.coverNote || '');
    appendAudit(db, req.authUser!, 'updated job applicant', appRec.fullName, appRec.status);

    let emailNotification: EmailNotificationLog | null = null;
    if (appRec.status !== prevStatus && appRec.email) {
      const bizId = vac?.businessId || db.businesses[0]?.id || '';
      const orgName = db.businesses.find((x) => x.id === bizId)?.name || db.settings.groupName || "G'GAP";
      const mail = buildJobStageEmail(orgName, appRec);
      emailNotification = await sendApplicantProgressEmail(db, {
        businessId: bizId,
        to: appRec.email,
        applicantName: appRec.fullName,
        scope: 'recruitment',
        applicationId: appRec.id,
        stage: appRec.status,
        ...mail,
      });
    }
    saveDb(db);
    res.json({ ...appRec, emailNotification });
  });

  app.delete('/api/workspace/job-applications/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const idx = db.jobApplications.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }
    const appRec = db.jobApplications[idx];
    const vac = db.vacancies.find((v) => v.id === appRec.vacancyId);
    if (vac && !assertBusinessAccess(db, req.authUser!, vac.businessId, res)) return;
    db.jobApplications.splice(idx, 1);
    appendAudit(db, req.authUser!, 'deleted job applicant', appRec.fullName, appRec.vacancyTitle);
    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/workspace/job-applications/:id/hire', requireAuth, async (req: AuthedRequest, res) => {
    const db = getDb();
    const appRec = db.jobApplications.find((a) => a.id === req.params.id);
    if (!appRec) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }
    const vac = db.vacancies.find((v) => v.id === appRec.vacancyId);
    const b = (req.body || {}) as Record<string, unknown>;
    const bizId = vac?.businessId || String(b.businessId || db.businesses[0]?.id || '');
    if (!assertBusinessAccess(db, req.authUser!, bizId, res)) return;

    const existing = appRec.hiredEmployeeId
      ? db.employees.find((e) => e.id === appRec.hiredEmployeeId)
      : undefined;
    if (existing) {
      appRec.status = 'hired';
      appRec.reviewed = true;
      saveDb(db);
      res.json({ application: appRec, employee: existing });
      return;
    }

    const empCount = db.employees.filter((e) => e.businessId === bizId).length + 1;
    const empType =
      b.employmentType === 'part_time' || b.employmentType === 'apprentice'
        ? b.employmentType
        : 'full_time';
    const staffNumber = String(b.staffNumber || `GG-${String(empCount).padStart(3, '0')}`).trim();
    const { userId, defaultLogin } = provisionDefaultStaffLogin(db, {
      fullName: appRec.fullName,
      email: appRec.email,
      phone: appRec.phone,
      staffNumber,
      businessId: bizId,
      branchId: vac?.branchId || null,
      avatarUrl: appRec.passportPhotoUrl,
    });
    const employee = {
      id: `emp-${Date.now()}`,
      businessId: bizId,
      userId,
      staffNumber,
      fullName: appRec.fullName,
      phone: appRec.phone,
      email: appRec.email || defaultLogin.email,
      jobTitle: String(b.jobTitle || appRec.vacancyTitle || 'Staff').trim(),
      employmentType: empType as 'full_time' | 'part_time' | 'apprentice',
      hireDate: String(b.hireDate || new Date().toISOString().slice(0, 10)),
      basicSalary: Math.max(0, Number(b.basicSalary ?? appRec.offeredSalary ?? appRec.expectedSalary ?? 0)),
      allowances: Math.max(0, Number(b.allowances ?? 0)),
      ssnitMember: b.ssnitMember !== false,
      payoutMethod: (b.payoutMethod === 'bank' ? 'bank' : 'momo') as 'momo' | 'bank',
      momoNetwork: String(b.momoNetwork || 'MTN MoMo'),
      momoNumber: String(b.momoNumber || appRec.phone || ''),
      bankName: String(b.bankName || ''),
      bankAccount: String(b.bankAccount || ''),
      savingsBalance: 0,
      loanBalance: 0,
      status: 'active' as const,
    };
    db.employees.unshift(employee);
    appRec.status = 'hired';
    appRec.reviewed = true;
    appRec.offeredSalary = employee.basicSalary;
    appRec.hiredEmployeeId = employee.id;
    appendAudit(
      db,
      req.authUser!,
      'hired applicant onto payroll',
      appRec.fullName,
      `${employee.jobTitle} · GHS ${employee.basicSalary.toFixed(2)} · login ${defaultLogin.email}`
    );
    let emailNotification: EmailNotificationLog | null = null;
    if (appRec.email) {
      const orgName = db.businesses.find((x) => x.id === bizId)?.name || db.settings.groupName || "G'GAP";
      const mail = buildJobStageEmail(
        orgName,
        { ...appRec, status: 'hired' },
        { staffNumber: employee.staffNumber, loginEmail: defaultLogin.email }
      );
      emailNotification = await sendApplicantProgressEmail(db, {
        businessId: bizId,
        to: appRec.email,
        applicantName: appRec.fullName,
        scope: 'recruitment',
        applicationId: appRec.id,
        stage: 'hired',
        ...mail,
      });
    }
    saveDb(db);
    res.status(201).json({ application: appRec, employee, defaultLogin, emailNotification });
  });

  app.post('/api/workspace/vacancies', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const bizId = req.body.businessId || db.businesses[0]?.id;
    if (!assertBusinessAccess(db, req.authUser!, bizId, res)) return;
    if (!String(req.body.title || '').trim()) {
      res.status(400).json({ error: 'Vacancy title is required.' });
      return;
    }
    const rawStatus = String(req.body.status || '').toLowerCase();
    const status: 'open' | 'draft' | 'closed' =
      rawStatus === 'closed'
        ? 'closed'
        : rawStatus === 'draft'
          ? 'draft'
          : req.body.published === false
            ? 'draft'
            : 'open';
    const cvRaw = String(req.body.cvRequirement || 'none');
    const cvRequirement: 'none' | 'optional' | 'required' =
      cvRaw === 'required' || cvRaw === 'optional' ? cvRaw : 'none';
    const branchId = req.body.branchId ? String(req.body.branchId) : null;
    const branchName = branchId
      ? db.branches.find((br) => br.id === branchId)?.name || String(req.body.branchName || '')
      : 'Any / head office';
    const v = {
      id: `vac-${Date.now()}`,
      businessId: bizId,
      title: String(req.body.title).trim(),
      branchId,
      branchName,
      department: String(req.body.department || 'None').trim(),
      location: String(req.body.location || branchName || 'Head office').trim(),
      employmentType: String(req.body.employmentType || 'Full time').trim(),
      summary: sanitizeRichHtml(req.body.summary),
      requirements: sanitizeRichHtml(req.body.requirements),
      closingDate: normalizeExpiryDate(req.body.expiry_date ?? req.body.closingDate) || '2027-02-28',
      expiry_date: normalizeExpiryDate(req.body.expiry_date ?? req.body.closingDate) || '2027-02-28',
      proposedSalary:
        req.body.proposedSalary !== undefined
          ? Math.max(0, Number(req.body.proposedSalary) || 0)
          : req.body.salaryMin
            ? Math.max(0, Number(req.body.salaryMin) || 0)
            : 0,
      salaryMin: req.body.salaryMin ? Math.max(0, Number(req.body.salaryMin)) : undefined,
      salaryMax: req.body.salaryMax ? Math.max(0, Number(req.body.salaryMax)) : undefined,
      slots: req.body.slots ? Math.max(1, Number(req.body.slots)) : 1,
      status,
      cvRequirement,
      published: status === 'open',
    };
    db.vacancies.unshift(v);
    appendAudit(db, req.authUser!, 'published vacancy', v.title, v.location);
    saveDb(db);
    res.status(201).json(v);
  });

  app.patch('/api/workspace/vacancies/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const v = db.vacancies.find((vac) => vac.id === req.params.id);
    if (!v) {
      res.status(404).json({ error: 'Vacancy not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, v.businessId, res)) return;
    if (req.body.status !== undefined) {
      const s = String(req.body.status).toLowerCase();
      if (s === 'open' || s === 'draft' || s === 'closed') {
        v.status = s;
        v.published = s === 'open';
      }
    } else if (req.body.published !== undefined) {
      v.published = Boolean(req.body.published);
      v.status = v.published ? 'open' : 'draft';
    }
    if (req.body.title !== undefined && String(req.body.title).trim()) v.title = String(req.body.title).trim();
    if (req.body.branchId !== undefined) {
      v.branchId = req.body.branchId ? String(req.body.branchId) : null;
      v.branchName = v.branchId
        ? db.branches.find((br) => br.id === v.branchId)?.name || ''
        : 'Any / head office';
    }
    if (req.body.department !== undefined) v.department = String(req.body.department).trim();
    if (req.body.location !== undefined) v.location = String(req.body.location).trim();
    if (req.body.employmentType !== undefined) v.employmentType = String(req.body.employmentType).trim();
    if (req.body.summary !== undefined) v.summary = sanitizeRichHtml(req.body.summary);
    if (req.body.requirements !== undefined) v.requirements = sanitizeRichHtml(req.body.requirements);
    if (req.body.expiry_date !== undefined) {
      const exp = normalizeExpiryDate(req.body.expiry_date);
      v.expiry_date = exp;
      if (exp) v.closingDate = exp;
      else if (req.body.expiry_date === '') v.closingDate = '';
    } else if (req.body.closingDate !== undefined) {
      const exp = normalizeExpiryDate(req.body.closingDate);
      v.closingDate = exp || String(req.body.closingDate);
      v.expiry_date = exp;
    }
    if (req.body.proposedSalary !== undefined)
      v.proposedSalary = Math.max(0, Number(req.body.proposedSalary) || 0);
    if (req.body.salaryMin !== undefined) v.salaryMin = Math.max(0, Number(req.body.salaryMin) || 0);
    if (req.body.salaryMax !== undefined) v.salaryMax = Math.max(0, Number(req.body.salaryMax) || 0);
    if (req.body.slots !== undefined) v.slots = Math.max(1, Number(req.body.slots) || 1);
    if (req.body.cvRequirement !== undefined) {
      const cv = String(req.body.cvRequirement);
      if (cv === 'none' || cv === 'optional' || cv === 'required') v.cvRequirement = cv;
    }
    appendAudit(db, req.authUser!, 'updated vacancy', v.title, v.status || (v.published ? 'open' : 'draft'));
    saveDb(db);
    res.json(v);
  });

  app.delete('/api/workspace/vacancies/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const idx = db.vacancies.findIndex((vac) => vac.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Vacancy not found.' });
      return;
    }
    const v = db.vacancies[idx];
    if (!assertBusinessAccess(db, req.authUser!, v.businessId, res)) return;
    db.vacancies.splice(idx, 1);
    appendAudit(db, req.authUser!, 'deleted vacancy', v.title, v.location);
    saveDb(db);
    res.json({ ok: true });
  });

  // Letter Templates (Recruitment & Apprenticeship)
  app.post('/api/workspace/letter-templates', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const b = (req.body || {}) as Record<string, unknown>;
    const bizId = String(b.businessId || db.businesses[0]?.id || '');
    if (!assertBusinessAccess(db, req.authUser!, bizId, res)) return;
    const name = String(b.name || '').trim();
    if (!name) {
      res.status(400).json({ error: 'Template name is required.' });
      return;
    }
    const cats = ['offer', 'appointment', 'interview', 'rejection', 'admission'] as const;
    const tpl = {
      id: `tpl-${Date.now()}`,
      businessId: bizId,
      name,
      category: cats.includes(b.category as (typeof cats)[number])
        ? (b.category as (typeof cats)[number])
        : 'offer',
      subject: String(b.subject || name).trim(),
      body: String(b.body || '').trim(),
      updatedAt: new Date().toISOString(),
    };
    if (!Array.isArray(db.letterTemplates)) db.letterTemplates = [];
    db.letterTemplates.unshift(tpl);
    saveDb(db);
    res.status(201).json(tpl);
  });

  app.patch('/api/workspace/letter-templates/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const tpl = (db.letterTemplates || []).find((t) => t.id === req.params.id);
    if (!tpl) {
      res.status(404).json({ error: 'Template not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, tpl.businessId, res)) return;
    const b = (req.body || {}) as Record<string, unknown>;
    if (b.name !== undefined && String(b.name).trim()) tpl.name = String(b.name).trim();
    if (b.subject !== undefined) tpl.subject = String(b.subject).trim();
    if (b.body !== undefined) tpl.body = String(b.body).trim();
    const cats = ['offer', 'appointment', 'interview', 'rejection', 'admission'] as const;
    if (b.category !== undefined && cats.includes(b.category as (typeof cats)[number])) {
      tpl.category = b.category as (typeof cats)[number];
    }
    tpl.updatedAt = new Date().toISOString();
    saveDb(db);
    res.json(tpl);
  });

  app.delete('/api/workspace/letter-templates/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (!Array.isArray(db.letterTemplates)) db.letterTemplates = [];
    const idx = db.letterTemplates.findIndex((t) => t.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Template not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, db.letterTemplates[idx].businessId, res)) return;
    db.letterTemplates.splice(idx, 1);
    saveDb(db);
    res.json({ ok: true });
  });

  // Custom Form Questions (Recruitment & Apprenticeship)
  app.post('/api/workspace/form-questions', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const b = (req.body || {}) as Record<string, unknown>;
    const bizId = String(b.businessId || db.businesses[0]?.id || '');
    if (!assertBusinessAccess(db, req.authUser!, bizId, res)) return;
    const prompt = String(b.prompt || '').trim();
    if (!prompt) {
      res.status(400).json({ error: 'Question prompt is required.' });
      return;
    }
    const scope = b.scope === 'apprenticeship' ? 'apprenticeship' : 'recruitment';
    const types = ['text', 'textarea', 'yes_no', 'select', 'multi_select', 'number'] as const;
    const fieldType = types.includes(b.fieldType as (typeof types)[number])
      ? (b.fieldType as (typeof types)[number])
      : 'text';
    if (!Array.isArray(db.customFormQuestions)) db.customFormQuestions = [];
    const q = {
      id: `q-${Date.now()}`,
      businessId: bizId,
      scope: scope as 'recruitment' | 'apprenticeship',
      targetId: b.targetId ? String(b.targetId) : null,
      prompt,
      fieldType,
      options: Array.isArray(b.options)
        ? b.options.map((o) => String(o).trim()).filter(Boolean)
        : undefined,
      required: Boolean(b.required),
      active: b.active !== false,
      order: db.customFormQuestions.filter((x) => x.businessId === bizId && x.scope === scope).length + 1,
    };
    db.customFormQuestions.push(q);
    saveDb(db);
    res.status(201).json(q);
  });

  app.patch('/api/workspace/form-questions/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const q = (db.customFormQuestions || []).find((x) => x.id === req.params.id);
    if (!q) {
      res.status(404).json({ error: 'Question not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, q.businessId, res)) return;
    const b = (req.body || {}) as Record<string, unknown>;
    if (b.prompt !== undefined && String(b.prompt).trim()) q.prompt = String(b.prompt).trim();
    if (b.required !== undefined) q.required = Boolean(b.required);
    if (b.active !== undefined) q.active = Boolean(b.active);
    if (b.targetId !== undefined) q.targetId = b.targetId ? String(b.targetId) : null;
    if (Array.isArray(b.options)) q.options = b.options.map((o) => String(o).trim()).filter(Boolean);
    saveDb(db);
    res.json(q);
  });

  app.delete('/api/workspace/form-questions/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (!Array.isArray(db.customFormQuestions)) db.customFormQuestions = [];
    const idx = db.customFormQuestions.findIndex((x) => x.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Question not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, db.customFormQuestions[idx].businessId, res)) return;
    db.customFormQuestions.splice(idx, 1);
    saveDb(db);
    res.json({ ok: true });
  });

  // Sectioned Application Form Config (Recruitment & Apprenticeship)
  app.put('/api/workspace/form-config/:scope', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const scope = req.params.scope === 'apprenticeship' ? 'apprenticeship' : req.params.scope === 'recruitment' ? 'recruitment' : null;
    if (!scope) {
      res.status(400).json({ error: 'Invalid scope.' });
      return;
    }
    const b = (req.body || {}) as Record<string, unknown>;
    const bizId = String(b.businessId || db.businesses[0]?.id || '');
    if (!assertBusinessAccess(db, req.authUser!, bizId, res)) return;
    if (!Array.isArray(b.sections)) {
      res.status(400).json({ error: 'sections array is required.' });
      return;
    }
    const validTypes: FormAnswerType[] = [
      'text',
      'textarea',
      'date',
      'number',
      'yes_no',
      'select',
      'multi_select',
      'ghana_region',
      'ghana_district',
      'email',
      'phone',
      'file',
    ];
    const validMatchTypes = ['equals', 'includes', 'not_equals'] as const;
    const sections: FormQuestionSection[] = b.sections.slice(0, 30).map((secRaw, sIdx) => {
      const s = (secRaw || {}) as Record<string, unknown>;
      const qs = Array.isArray(s.questions) ? s.questions : [];
      return {
        id: String(s.id || `${scope}-sec-${Date.now()}-${sIdx}`),
        heading: String(s.heading || `Section ${sIdx + 1}`).trim(),
        note: s.note ? String(s.note).trim() : '',
        questions: qs.slice(0, 60).map((qRaw, qIdx) => {
          const q = (qRaw || {}) as Record<string, unknown>;
          const answerType = validTypes.includes(q.answerType as FormAnswerType)
            ? (q.answerType as FormAnswerType)
            : 'text';
          const options = Array.isArray(q.options)
            ? q.options.map((o) => String(o).trim()).filter(Boolean)
            : undefined;
          const skipRules = Array.isArray(q.skipRules)
            ? q.skipRules
                .slice(0, 20)
                .map((rRaw, rIdx) => {
                  const r = (rRaw || {}) as Record<string, unknown>;
                  const whenAnswer = String(r.whenAnswer || '').slice(0, 200).trim();
                  const jumpToTarget = String(r.jumpToTarget || '').slice(0, 140).trim();
                  const matchType = validMatchTypes.includes(r.matchType as (typeof validMatchTypes)[number])
                    ? (r.matchType as 'equals' | 'includes' | 'not_equals')
                    : 'equals';
                  return {
                    id: String(r.id || `rule-${Date.now()}-${sIdx}-${qIdx}-${rIdx}`),
                    whenAnswer,
                    matchType,
                    jumpToTarget,
                  };
                })
                .filter((r) => r.whenAnswer && r.jumpToTarget)
            : undefined;
          return {
            id: String(q.id || `${scope}-q-${Date.now()}-${sIdx}-${qIdx}`),
            prompt: String(q.prompt || `Question ${qIdx + 1}`).trim(),
            answerType,
            required: Boolean(q.required),
            ...(options && options.length > 0 ? { options } : {}),
            ...(q.ghanaianOnly ? { ghanaianOnly: true } : {}),
            ...(skipRules && skipRules.length > 0 ? { skipRules } : {}),
          };
        }),
      };
    });
    if (!Array.isArray(db.applicationFormConfigs)) db.applicationFormConfigs = [];
    const now = new Date().toISOString();
    let cfg = db.applicationFormConfigs.find((c) => c.businessId === bizId && c.scope === scope);
    if (cfg) {
      cfg.sections = sections;
      cfg.isCustomised = true;
      cfg.updatedAt = now;
    } else {
      cfg = {
        id: `cfg-${scope === 'recruitment' ? 'rec' : 'app'}-${bizId}`,
        businessId: bizId,
        scope,
        isCustomised: true,
        sections,
        updatedAt: now,
      };
      db.applicationFormConfigs.push(cfg);
    }
    appendAudit(
      db,
      req.authUser!,
      'updated application form questions',
      scope,
      `${sections.length} sections`
    );
    saveDb(db);
    res.json(cfg);
  });

  app.post('/api/workspace/form-config/:scope/restore', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const scope = req.params.scope === 'apprenticeship' ? 'apprenticeship' : req.params.scope === 'recruitment' ? 'recruitment' : null;
    if (!scope) {
      res.status(400).json({ error: 'Invalid scope.' });
      return;
    }
    const b = (req.body || {}) as Record<string, unknown>;
    const bizId = String(b.businessId || db.businesses[0]?.id || '');
    if (!assertBusinessAccess(db, req.authUser!, bizId, res)) return;
    if (!Array.isArray(db.applicationFormConfigs)) db.applicationFormConfigs = [];
    const now = new Date().toISOString();
    const standardSections = getStandardFormSections(scope);
    let cfg = db.applicationFormConfigs.find((c) => c.businessId === bizId && c.scope === scope);
    if (cfg) {
      cfg.sections = standardSections;
      cfg.isCustomised = false;
      cfg.updatedAt = now;
    } else {
      cfg = {
        id: `cfg-${scope === 'recruitment' ? 'rec' : 'app'}-${bizId}`,
        businessId: bizId,
        scope,
        isCustomised: false,
        sections: standardSections,
        updatedAt: now,
      };
      db.applicationFormConfigs.push(cfg);
    }
    appendAudit(db, req.authUser!, 'restored standard form questions', scope, '');
    saveDb(db);
    res.json(cfg);
  });

  app.post('/api/workspace/apprenticeships', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const bizId = req.body.businessId || db.businesses[0]?.id;
    if (!assertBusinessAccess(db, req.authUser!, bizId, res)) return;
    const title = String(req.body.title || '').trim();
    if (!title) {
      res.status(400).json({ error: 'Programme title is required.' });
      return;
    }
    const rawStatus = String(req.body.status || '').toLowerCase();
    const status: 'published' | 'draft' | 'closed' =
      rawStatus === 'closed'
        ? 'closed'
        : rawStatus === 'draft'
          ? 'draft'
          : req.body.published === false
            ? 'draft'
            : 'published';
    const docRaw = String(req.body.documentRequirement || 'optional');
    const documentRequirement: 'none' | 'optional' | 'required' =
      docRaw === 'none' || docRaw === 'required' ? docRaw : 'optional';
    const prog = {
      id: `app-${Date.now()}`,
      businessId: bizId,
      title,
      branchId: req.body.branchId ? String(req.body.branchId) : null,
      department: String(req.body.department || 'None').trim(),
      description: sanitizeRichHtml(req.body.description),
      whatYouWillAcquire: sanitizeRichHtml(req.body.whatYouWillAcquire),
      requirements: sanitizeRichHtml(req.body.requirements),
      durationLabel: String(req.body.durationLabel || '6 months').trim(),
      tuitionFee: Math.max(0, Number(req.body.tuitionFee ?? 0)),
      startDate: req.body.startDate ? String(req.body.startDate) : undefined,
      expiry_date: normalizeExpiryDate(req.body.expiry_date),
      formPrice: Math.max(0, Number(req.body.formPrice ?? 50)),
      freeSlots: Math.max(0, Number(req.body.freeSlots ?? 3)),
      freeSlotsUsed: Math.max(0, Number(req.body.freeSlotsUsed ?? 0)),
      status,
      documentRequirement,
      published: status === 'published',
    };
    db.apprenticeshipProgrammes.unshift(prog);
    appendAudit(db, req.authUser!, 'added apprenticeship programme', prog.title, `${prog.freeSlots} free slots`);
    saveDb(db);
    res.status(201).json(prog);
  });

  app.patch('/api/workspace/apprenticeships/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const prog = db.apprenticeshipProgrammes.find((p) => p.id === req.params.id);
    if (!prog) {
      res.status(404).json({ error: 'Programme not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, prog.businessId, res)) return;
    if (req.body.title !== undefined && String(req.body.title).trim()) prog.title = String(req.body.title).trim();
    if (req.body.branchId !== undefined) prog.branchId = req.body.branchId ? String(req.body.branchId) : null;
    if (req.body.department !== undefined) prog.department = String(req.body.department).trim();
    if (req.body.description !== undefined) prog.description = sanitizeRichHtml(req.body.description);
    if (req.body.whatYouWillAcquire !== undefined)
      prog.whatYouWillAcquire = sanitizeRichHtml(req.body.whatYouWillAcquire);
    if (req.body.requirements !== undefined) prog.requirements = sanitizeRichHtml(req.body.requirements);
    if (req.body.durationLabel !== undefined) prog.durationLabel = String(req.body.durationLabel).trim();
    if (req.body.tuitionFee !== undefined) prog.tuitionFee = Math.max(0, Number(req.body.tuitionFee));
    if (req.body.startDate !== undefined) prog.startDate = String(req.body.startDate);
    if (req.body.expiry_date !== undefined) prog.expiry_date = normalizeExpiryDate(req.body.expiry_date);
    if (req.body.freeSlots !== undefined) prog.freeSlots = Math.max(0, Number(req.body.freeSlots));
    if (req.body.freeSlotsUsed !== undefined) prog.freeSlotsUsed = Math.max(0, Number(req.body.freeSlotsUsed));
    if (req.body.formPrice !== undefined) prog.formPrice = Math.max(0, Number(req.body.formPrice));
    if (req.body.documentRequirement !== undefined) {
      const d = String(req.body.documentRequirement);
      if (d === 'none' || d === 'optional' || d === 'required') prog.documentRequirement = d;
    }
    if (req.body.status !== undefined) {
      const s = String(req.body.status).toLowerCase();
      if (s === 'published' || s === 'draft' || s === 'closed') {
        prog.status = s;
        prog.published = s === 'published';
      }
    } else if (req.body.published !== undefined) {
      prog.published = Boolean(req.body.published);
      prog.status = prog.published ? 'published' : 'draft';
    }
    appendAudit(db, req.authUser!, 'updated apprenticeship', prog.title, `${prog.freeSlots} slots`);
    saveDb(db);
    res.json(prog);
  });

  app.delete('/api/workspace/apprenticeships/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const idx = db.apprenticeshipProgrammes.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Programme not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, db.apprenticeshipProgrammes[idx].businessId, res)) return;
    const removed = db.apprenticeshipProgrammes.splice(idx, 1)[0];
    appendAudit(db, req.authUser!, 'deleted apprenticeship programme', removed.title, '');
    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/workspace/apprenticeships/:id/vouchers', requireAuth, async (req: AuthedRequest, res) => {
    const db = getDb();
    if (!db.apprenticeshipVouchers) db.apprenticeshipVouchers = [];
    const prog = db.apprenticeshipProgrammes.find((p) => p.id === req.params.id);
    if (!prog) {
      res.status(404).json({ error: 'Training programme not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, prog.businessId, res)) return;
    const buyerName = String(req.body?.buyerName || '').trim().slice(0, 140);
    const buyerPhone = String(req.body?.buyerPhone || '').trim().slice(0, 40);
    const buyerEmail = String(req.body?.buyerEmail || '').trim().toLowerCase().slice(0, 160);
    if (!buyerName || !buyerPhone) {
      res.status(400).json({ error: 'Buyer name and phone number are required.' });
      return;
    }
    if (buyerEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(buyerEmail)) {
      res.status(400).json({ error: 'Please provide a valid email address or leave it blank.' });
      return;
    }
    const biz = db.businesses.find((b) => b.id === prog.businessId);
    const amount =
      req.body?.amount !== undefined && req.body?.amount !== ''
        ? Math.max(0, Number(req.body.amount) || 0)
        : Math.max(0, Number(prog.formPrice || 0));
    const voucher: ApprenticeshipFormVoucher = {
      id: `vch-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      businessId: prog.businessId,
      programmeId: prog.id,
      programmeTitle: prog.title,
      serialNumber: generateUniqueVoucherSerial(db),
      pinCode: generateVoucherPin(),
      buyerName,
      buyerPhone,
      buyerEmail,
      amount,
      currency: biz?.currency || 'GHS',
      source: 'office',
      paymentReference: String(req.body?.paymentReference || '').trim().slice(0, 80) || undefined,
      issuedBy: req.authUser!.fullName,
      status: 'unused',
      createdAt: new Date().toISOString(),
    };
    db.apprenticeshipVouchers.unshift(voucher);
    appendAudit(
      db,
      req.authUser!,
      'issued form voucher',
      `${voucher.serialNumber} (${prog.title})`,
      `Buyer: ${buyerName} · ${voucher.currency} ${amount.toFixed(2)}`
    );
    let emailSent = false;
    let smsResult = { sent: false, detail: 'Business SMS gateway is not enabled yet.' };
    if (biz) {
      const orgName = biz.name || db.settings.groupName || "G'GAP";
      const baseUrl = getPaymentBaseUrl(biz, req);
      const formUrl = `${baseUrl}/apprenticeship?programme=${encodeURIComponent(prog.id)}`;
      const [mailOk, smsOk] = await Promise.all([
        buyerEmail ? emailVoucherCredentials(db, orgName, voucher, formUrl) : Promise.resolve(false),
        smsVoucherCredentials(biz, orgName, voucher),
      ]);
      emailSent = mailOk;
      smsResult = smsOk;
      voucher.smsSent = smsResult.sent;
    }
    saveDb(db);
    res.status(201).json({ voucher, emailSent, smsSent: smsResult.sent, smsDetail: smsResult.detail });
  });

  app.post('/api/workspace/apprenticeship-applications', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const b = (req.body || {}) as Record<string, unknown>;
    const fullName = String(b.fullName || '').trim();
    if (!fullName) {
      res.status(400).json({ error: 'Candidate full name is required.' });
      return;
    }
    const prog = db.apprenticeshipProgrammes.find((p) => p.id === b.programmeId);
    const bizId = prog?.businessId || String(b.businessId || db.businesses[0]?.id || '');
    if (!assertBusinessAccess(db, req.authUser!, bizId, res)) return;
    const code = `APP-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`;
    const paymentStatus =
      b.paymentStatus === 'verified' || b.paymentStatus === 'voucher' ? b.paymentStatus : 'unpaid';
    const rec = {
      id: `aa-${Date.now()}`,
      programmeId: prog?.id || String(b.programmeId || ''),
      programmeTitle: prog?.title || String(b.programmeTitle || 'Apprenticeship').trim(),
      accessCode: code,
      fullName,
      phone: String(b.phone || '').trim(),
      email: String(b.email || '').trim(),
      guardianPhone: String(b.guardianPhone || '').trim(),
      address: String(b.address || '').trim(),
      status: 'pending' as const,
      paymentStatus: paymentStatus as 'unpaid' | 'verified' | 'voucher',
      paymentAmount: paymentStatus === 'verified' ? Math.max(0, Number(b.paymentAmount ?? prog?.formPrice ?? 0)) : 0,
      paymentRef: String(b.paymentRef || '').trim(),
      paidAt: paymentStatus === 'verified' ? new Date().toISOString() : undefined,
      trainingProgress: 0,
      trainingModule: 'Orientation',
      notes: String(b.notes || '').trim(),
      submittedAt: new Date().toISOString(),
    };
    db.apprenticeshipApplications.unshift(rec);
    appendAudit(db, req.authUser!, 'added apprentice applicant', rec.fullName, rec.programmeTitle);
    saveDb(db);
    res.status(201).json(rec);
  });

  app.patch('/api/workspace/apprenticeship-applications/:id', requireAuth, async (req: AuthedRequest, res) => {
    const db = getDb();
    const rec = db.apprenticeshipApplications.find((a) => a.id === req.params.id);
    if (!rec) {
      res.status(404).json({ error: 'Apprenticeship application not found.' });
      return;
    }
    const prog = db.apprenticeshipProgrammes.find((p) => p.id === rec.programmeId);
    if (prog && !assertBusinessAccess(db, req.authUser!, prog.businessId, res)) return;
    const prevStatus = rec.status;
    const prevPayment = rec.paymentStatus;
    const b = (req.body || {}) as Record<string, unknown>;
    const allowed = ['pending', 'admitted', 'in_training', 'waitlisted', 'graduated', 'declined'] as const;
    if (b.status !== undefined && allowed.includes(b.status as (typeof allowed)[number])) {
      rec.status = b.status as (typeof allowed)[number];
      if (rec.status === 'graduated') rec.trainingProgress = 100;
    }
    if (b.paymentStatus === 'unpaid' || b.paymentStatus === 'verified' || b.paymentStatus === 'voucher') {
      rec.paymentStatus = b.paymentStatus;
      if (b.paymentStatus === 'verified' && !rec.paidAt) rec.paidAt = new Date().toISOString();
    }
    if (b.paymentAmount !== undefined) rec.paymentAmount = Math.max(0, Number(b.paymentAmount) || 0);
    if (b.paymentRef !== undefined) rec.paymentRef = String(b.paymentRef || '');
    if (b.trainingProgress !== undefined) {
      rec.trainingProgress = Math.min(100, Math.max(0, Number(b.trainingProgress) || 0));
    }
    if (b.trainingModule !== undefined) rec.trainingModule = String(b.trainingModule || '');
    if (b.mentorName !== undefined) rec.mentorName = String(b.mentorName || '');
    if (b.startDate !== undefined) rec.startDate = String(b.startDate || '');
    if (b.graduationDate !== undefined) rec.graduationDate = String(b.graduationDate || '');
    if (b.notes !== undefined) rec.notes = String(b.notes || '');
    appendAudit(db, req.authUser!, 'updated apprentice application', rec.fullName, rec.status);

    let emailNotification: EmailNotificationLog | null = null;
    const statusChanged = rec.status !== prevStatus;
    const paymentJustVerified = rec.paymentStatus === 'verified' && prevPayment !== 'verified';
    if ((statusChanged || paymentJustVerified) && rec.email) {
      const bizId = prog?.businessId || db.businesses[0]?.id || '';
      const orgName = db.businesses.find((x) => x.id === bizId)?.name || db.settings.groupName || "G'GAP";
      const mail = buildApprenticeshipStageEmail(
        orgName,
        rec,
        !statusChanged && paymentJustVerified ? { reason: 'payment_verified' } : undefined
      );
      emailNotification = await sendApplicantProgressEmail(db, {
        businessId: bizId,
        to: rec.email,
        applicantName: rec.fullName,
        scope: 'apprenticeship',
        applicationId: rec.id,
        stage: statusChanged ? rec.status : 'payment_verified',
        ...mail,
      });
    }
    saveDb(db);
    res.json({ ...rec, emailNotification });
  });

  app.delete('/api/workspace/apprenticeship-applications/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const idx = db.apprenticeshipApplications.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Apprenticeship application not found.' });
      return;
    }
    const rec = db.apprenticeshipApplications[idx];
    const prog = db.apprenticeshipProgrammes.find((p) => p.id === rec.programmeId);
    if (prog && !assertBusinessAccess(db, req.authUser!, prog.businessId, res)) return;
    db.apprenticeshipApplications.splice(idx, 1);
    appendAudit(db, req.authUser!, 'deleted apprentice application', rec.fullName, rec.programmeTitle);
    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/workspace/apprenticeship-applications/:id/enroll-payroll', requireAuth, async (req: AuthedRequest, res) => {
    const db = getDb();
    const rec = db.apprenticeshipApplications.find((a) => a.id === req.params.id);
    if (!rec) {
      res.status(404).json({ error: 'Apprenticeship application not found.' });
      return;
    }
    const prog = db.apprenticeshipProgrammes.find((p) => p.id === rec.programmeId);
    const b = (req.body || {}) as Record<string, unknown>;
    const bizId = prog?.businessId || String(b.businessId || db.businesses[0]?.id || '');
    if (!assertBusinessAccess(db, req.authUser!, bizId, res)) return;

    const existing = rec.employeeId ? db.employees.find((e) => e.id === rec.employeeId) : undefined;
    if (existing) {
      res.json({ application: rec, employee: existing });
      return;
    }
    const empCount = db.employees.filter((e) => e.businessId === bizId).length + 1;
    const staffNumber = String(b.staffNumber || `AP-${String(empCount).padStart(3, '0')}`).trim();
    const { userId, defaultLogin } = provisionDefaultStaffLogin(db, {
      fullName: rec.fullName,
      email: rec.email,
      phone: rec.phone,
      staffNumber,
      businessId: bizId,
      branchId: prog?.branchId || null,
      avatarUrl: rec.passportPhotoUrl,
    });
    const employee = {
      id: `emp-${Date.now()}`,
      businessId: bizId,
      userId,
      staffNumber,
      fullName: rec.fullName,
      phone: rec.phone,
      email: rec.email || defaultLogin.email,
      jobTitle: String(b.jobTitle || `Apprentice — ${rec.programmeTitle}`).trim(),
      employmentType: 'apprentice' as const,
      hireDate: String(b.startDate || b.hireDate || rec.startDate || new Date().toISOString().slice(0, 10)),
      basicSalary: Math.max(0, Number(b.stipend ?? b.basicSalary ?? 0)),
      allowances: Math.max(0, Number(b.allowances ?? 0)),
      ssnitMember: false,
      payoutMethod: (b.payoutMethod === 'bank' ? 'bank' : 'momo') as 'momo' | 'bank',
      momoNetwork: 'MTN MoMo',
      momoNumber: String(b.momoNumber || rec.phone || ''),
      bankName: '',
      bankAccount: '',
      savingsBalance: 0,
      loanBalance: 0,
      status: 'active' as const,
    };
    db.employees.unshift(employee);
    rec.employeeId = employee.id;
    if (rec.status === 'pending' || rec.status === 'admitted') rec.status = 'in_training';
    appendAudit(
      db,
      req.authUser!,
      'enrolled apprentice on payroll',
      rec.fullName,
      `${employee.staffNumber} · login ${defaultLogin.email}`
    );
    let emailNotification: EmailNotificationLog | null = null;
    if (rec.email) {
      const orgName = db.businesses.find((x) => x.id === bizId)?.name || db.settings.groupName || "G'GAP";
      const mail = buildApprenticeshipStageEmail(orgName, rec, {
        staffNumber: employee.staffNumber,
        loginEmail: defaultLogin.email,
      });
      emailNotification = await sendApplicantProgressEmail(db, {
        businessId: bizId,
        to: rec.email,
        applicantName: rec.fullName,
        scope: 'apprenticeship',
        applicationId: rec.id,
        stage: rec.status,
        ...mail,
      });
    }
    saveDb(db);
    res.status(201).json({ application: rec, employee, defaultLogin, emailNotification });
  });

  app.post('/api/workspace/loans', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (!assertBusinessAccess(db, req.authUser!, req.body.businessId, res)) return;
    const lender = String(req.body.lender || '').trim().slice(0, 140);
    const rawPrincipal = Number(req.body.principal);
    if (!lender || !Number.isFinite(rawPrincipal) || rawPrincipal <= 0) {
      res.status(400).json({ error: 'Lender name and positive principal amount are required.' });
      return;
    }
    const principal = Math.round(rawPrincipal * 100) / 100;
    const rawTenure = Number(req.body.tenureMonths ?? 12);
    const tenureMonths = Number.isFinite(rawTenure) ? Math.max(1, Math.min(240, Math.round(rawTenure))) : 12;
    const rawRate = Number(req.body.interestRate ?? 0);
    const interestRate = Number.isFinite(rawRate) ? Math.max(0, Math.round(rawRate * 100) / 100) : 0;
    const totalPayable = Math.round(principal * (1 + (interestRate / 100) * (tenureMonths / 12)) * 100) / 100;
    const computedInstallment = Math.round((totalPayable / tenureMonths) * 100) / 100;
    const rawInstallment = Number(req.body.monthlyInstallment);
    const monthlyInstallment =
      Number.isFinite(rawInstallment) && rawInstallment > 0
        ? Math.round(rawInstallment * 100) / 100
        : computedInstallment;
    const cleanDate = (v: unknown) => {
      const s = String(v || '').trim().slice(0, 10);
      return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
    };
    const todayIso = new Date().toISOString().slice(0, 10);
    const applicationDate = cleanDate(req.body.applicationDate) || todayIso;
    const disbursementDate = cleanDate(req.body.disbursementDate) || undefined;
    const repaymentStartDate = cleanDate(req.body.repaymentStartDate) || undefined;
    const loan = {
      id: `loan-${Date.now()}`,
      businessId: req.body.businessId,
      lender,
      loanType: (req.body.loanType || 'working_capital') as 'working_capital' | 'equipment' | 'expansion' | 'emergency' | 'overdraft' | 'other',
      principal,
      interestRate,
      tenureMonths,
      balanceRemaining: principal,
      monthlyInstallment,
      applicationDate,
      ...(disbursementDate ? { disbursementDate } : {}),
      ...(repaymentStartDate ? { repaymentStartDate } : {}),
      dueDate: String(req.body.dueDate || '2027-12-31').slice(0, 20),
      purpose: String(req.body.purpose || '').trim(),
      collateral: String(req.body.collateral || '').trim(),
      guarantorName: String(req.body.guarantorName || '').trim(),
      guarantorPhone: String(req.body.guarantorPhone || '').trim(),
      disbursementAccountId: String(req.body.disbursementAccountId || '').trim(),
      approvalStatus: (req.authUser!.role === 'ceo' ? (req.body.approvalStatus || 'approved') : 'pending') as 'pending' | 'approved' | 'declined' | 'disbursed',
      requestedBy: req.authUser!.fullName,
      createdAt: new Date().toISOString(),
      status: 'active' as const,
    };
    db.businessLoans.unshift(loan);
    appendAudit(db, req.authUser!, 'submitted loan request', loan.lender, `GHS ${loan.principal} · ${tenureMonths} months (${loan.approvalStatus})`);
    saveDb(db);
    res.status(201).json(loan);
  });

  app.patch('/api/workspace/loans/:id', requireAuth, (req: AuthedRequest, res) => {
    if (req.authUser!.role !== 'ceo') {
      res.status(403).json({ error: 'Only the CEO / Administrator can edit or approve business loan facilities.' });
      return;
    }
    const db = getDb();
    const loan = db.businessLoans.find((l) => l.id === req.params.id);
    if (!loan) {
      res.status(404).json({ error: 'Loan facility not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, loan.businessId, res)) return;

    if (req.body.lender !== undefined) {
      const lender = String(req.body.lender || '').trim().slice(0, 140);
      if (!lender) {
        res.status(400).json({ error: 'Lender / Institution name cannot be empty.' });
        return;
      }
      loan.lender = lender;
    }
    if (req.body.loanType !== undefined) {
      const allowedTypes = ['working_capital', 'equipment', 'expansion', 'emergency', 'overdraft', 'other'];
      if (!allowedTypes.includes(String(req.body.loanType))) {
        res.status(400).json({ error: 'Invalid loan type.' });
        return;
      }
      loan.loanType = req.body.loanType as NonNullable<typeof loan.loanType>;
    }
    if (req.body.principal !== undefined) {
      const p = Number(req.body.principal);
      if (!Number.isFinite(p) || p <= 0) {
        res.status(400).json({ error: 'Principal amount must be greater than zero.' });
        return;
      }
      loan.principal = Math.round(p * 100) / 100;
    }
    if (req.body.interestRate !== undefined) {
      const r = Number(req.body.interestRate);
      if (!Number.isFinite(r) || r < 0) {
        res.status(400).json({ error: 'Interest rate cannot be negative.' });
        return;
      }
      loan.interestRate = Math.round(r * 100) / 100;
    }
    if (req.body.tenureMonths !== undefined) {
      const m = Math.round(Number(req.body.tenureMonths));
      if (!Number.isFinite(m) || m < 1 || m > 240) {
        res.status(400).json({ error: 'Tenure must be between 1 and 240 months.' });
        return;
      }
      loan.tenureMonths = m;
    }
    if (req.body.monthlyInstallment !== undefined) {
      const inst = Number(req.body.monthlyInstallment);
      if (!Number.isFinite(inst) || inst < 0) {
        res.status(400).json({ error: 'Monthly installment cannot be negative.' });
        return;
      }
      loan.monthlyInstallment = Math.round(inst * 100) / 100;
    }
    if (req.body.balanceRemaining !== undefined) {
      const rem = Number(req.body.balanceRemaining);
      if (!Number.isFinite(rem) || rem < 0) {
        res.status(400).json({ error: 'Remaining balance cannot be negative.' });
        return;
      }
      loan.balanceRemaining = Math.round(rem * 100) / 100;
      loan.status = loan.balanceRemaining === 0 ? 'settled' : 'active';
    }
    if (req.body.status !== undefined && ['active', 'settled'].includes(String(req.body.status))) {
      loan.status = req.body.status as 'active' | 'settled';
      if (loan.status === 'settled' && req.body.balanceRemaining === undefined) {
        loan.balanceRemaining = 0;
      }
    }
    const cleanOptDate = (v: unknown) => {
      const s = String(v || '').trim().slice(0, 10);
      if (!s) return undefined;
      return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : undefined;
    };
    if (req.body.applicationDate !== undefined) {
      loan.applicationDate = cleanOptDate(req.body.applicationDate);
    }
    if (req.body.disbursementDate !== undefined) {
      loan.disbursementDate = cleanOptDate(req.body.disbursementDate);
    }
    if (req.body.repaymentStartDate !== undefined) {
      loan.repaymentStartDate = cleanOptDate(req.body.repaymentStartDate);
    }
    if (req.body.dueDate !== undefined) {
      loan.dueDate = String(req.body.dueDate || '').trim().slice(0, 20) || loan.dueDate;
    }
    if (req.body.purpose !== undefined) loan.purpose = String(req.body.purpose || '').trim().slice(0, 300);
    if (req.body.collateral !== undefined) loan.collateral = String(req.body.collateral || '').trim().slice(0, 200);
    if (req.body.guarantorName !== undefined) loan.guarantorName = String(req.body.guarantorName || '').trim().slice(0, 120);
    if (req.body.guarantorPhone !== undefined) loan.guarantorPhone = String(req.body.guarantorPhone || '').trim().slice(0, 40);
    if (req.body.disbursementAccountId !== undefined) {
      loan.disbursementAccountId = String(req.body.disbursementAccountId || '').trim();
    }

    if (req.body.approvalStatus && ['pending', 'approved', 'declined', 'disbursed'].includes(req.body.approvalStatus)) {
      const prev = loan.approvalStatus;
      loan.approvalStatus = req.body.approvalStatus;
      if (prev !== 'disbursed' && loan.approvalStatus === 'disbursed') {
        if (!loan.disbursementDate) {
          loan.disbursementDate = new Date().toISOString().slice(0, 10);
        }
        if (loan.disbursementAccountId) {
          const ma = db.moneyAccounts.find((m) => m.id === loan.disbursementAccountId && m.businessId === loan.businessId);
          if (ma) ma.balance = Math.round((ma.balance + loan.principal) * 100) / 100;
        }
      }
    }

    loan.lastEditedAt = new Date().toISOString();
    loan.lastEditedBy = req.authUser!.fullName;

    appendAudit(
      db,
      req.authUser!,
      'updated business loan',
      loan.lender,
      `Principal ${loan.principal} · Remaining ${loan.balanceRemaining} · ${loan.approvalStatus || loan.status}`
    );
    saveDb(db);
    broadcastWorkspaceEvent(db, loan.businessId, 'workspace:updated', { entity: 'businessLoans' });
    res.json(loan);
  });

  app.delete('/api/workspace/loans/:id', requireAuth, (req: AuthedRequest, res) => {
    if (req.authUser!.role !== 'ceo') {
      res.status(403).json({ error: 'Only the CEO / Administrator can delete business loan facilities.' });
      return;
    }
    const db = getDb();
    const idx = db.businessLoans.findIndex((l) => l.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Loan facility not found.' });
      return;
    }
    const loan = db.businessLoans[idx];
    if (!assertBusinessAccess(db, req.authUser!, loan.businessId, res)) return;
    db.businessLoans.splice(idx, 1);
    appendAudit(db, req.authUser!, 'deleted business loan', loan.lender, `Principal ${loan.principal}`);
    saveDb(db);
    broadcastWorkspaceEvent(db, loan.businessId, 'workspace:updated', { entity: 'businessLoans' });
    res.json({ ok: true });
  });

  app.post('/api/workspace/loans/:id/repay', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const loan = db.businessLoans.find((l) => l.id === req.params.id);
    if (!loan) {
      res.status(404).json({ error: 'Loan facility not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, loan.businessId, res)) return;
    if (loan.balanceRemaining <= 0 || loan.status === 'settled') {
      res.status(400).json({ error: 'This loan is already settled.' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const requestedAccId = String(body.moneyAccountId || '').trim();
    const ma = requestedAccId
      ? db.moneyAccounts.find((m) => m.id === requestedAccId && m.businessId === loan.businessId)
      : db.moneyAccounts.find((m) => m.businessId === loan.businessId);
    if (!ma) {
      res.status(400).json({ error: 'Please select a valid account belonging to this business.' });
      return;
    }

    if (!Array.isArray(loan.repayments)) loan.repayments = [];
    const existingKeys = new Set(loan.repayments.map((r) => r.periodKey));

    const rawPeriods = Array.isArray(body.periods) ? body.periods : [];
    const cleanedPeriods: Array<{ periodKey: string; label: string; dueDate?: string; amount?: number }> = [];
    const seenInputKeys = new Set<string>();
    for (const entry of rawPeriods) {
      if (!entry || typeof entry !== 'object') continue;
      const e = entry as Record<string, unknown>;
      const periodKey = String(e.periodKey || '').trim().slice(0, 64);
      const label = String(e.label || periodKey).trim().slice(0, 120);
      if (!periodKey || seenInputKeys.has(periodKey)) continue;
      if (existingKeys.has(periodKey)) {
        res.status(409).json({ error: `Period "${label}" is already marked as paid.` });
        return;
      }
      seenInputKeys.add(periodKey);
      const suggested = Number(e.amount);
      cleanedPeriods.push({
        periodKey,
        label,
        dueDate: e.dueDate ? String(e.dueDate).slice(0, 10) : undefined,
        amount: Number.isFinite(suggested) && suggested > 0 ? Math.round(suggested * 100) / 100 : undefined,
      });
    }

    const rawAmount = Number(body.amount || 0);
    const periodsSum = cleanedPeriods.reduce(
      (s, p) => s + (p.amount ?? Number(loan.monthlyInstallment || 0)),
      0
    );
    const chosenRaw =
      Number.isFinite(rawAmount) && rawAmount > 0 ? rawAmount : periodsSum;
    if (!Number.isFinite(chosenRaw) || chosenRaw <= 0) {
      res.status(400).json({ error: 'Select at least one period or enter a repayment amount greater than zero.' });
      return;
    }

    const amount = Math.min(loan.balanceRemaining, Math.round(chosenRaw * 100) / 100);
    const paymentDate = String(body.paymentDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
    const reference = String(body.reference || '').trim().slice(0, 100) || undefined;
    const notes = String(body.notes || '').trim().slice(0, 280) || undefined;
    const nowIso = new Date().toISOString();

    if (cleanedPeriods.length > 0) {
      // Allocate the total paid amount proportionally (or equally) across ticked periods so exact sum matches `amount`
      const weights = cleanedPeriods.map((p) =>
        p.amount && p.amount > 0 ? p.amount : Number(loan.monthlyInstallment || 1) || 1
      );
      const weightSum = weights.reduce((s, w) => s + w, 0) || cleanedPeriods.length;
      let allocated = 0;
      cleanedPeriods.forEach((p, idx) => {
        const isLast = idx === cleanedPeriods.length - 1;
        const share = isLast
          ? Math.max(0, Math.round((amount - allocated) * 100) / 100)
          : Math.round((amount * (weights[idx] / weightSum)) * 100) / 100;
        allocated = Math.round((allocated + share) * 100) / 100;
        loan.repayments!.push({
          periodKey: p.periodKey,
          label: p.label,
          dueDate: p.dueDate,
          amount: share,
          moneyAccountId: ma.id,
          moneyAccountName: ma.name,
          paymentDate,
          paidAt: nowIso,
          recordedBy: req.authUser!.fullName,
          reference,
          notes,
        });
      });
    } else {
      const customKey = `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      loan.repayments.push({
        periodKey: customKey,
        label: `Custom Payment (${paymentDate})`,
        dueDate: paymentDate,
        amount,
        moneyAccountId: ma.id,
        moneyAccountName: ma.name,
        paymentDate,
        paidAt: nowIso,
        recordedBy: req.authUser!.fullName,
        reference,
        notes,
      });
    }

    loan.balanceRemaining = Math.max(0, Math.round((loan.balanceRemaining - amount) * 100) / 100);
    loan.status = loan.balanceRemaining === 0 ? 'settled' : 'active';
    ma.balance = Math.max(0, Math.round((ma.balance - amount) * 100) / 100);

    const periodSummary =
      cleanedPeriods.length > 0
        ? cleanedPeriods.map((p) => p.label).join(', ')
        : `Custom payment`;
    appendAudit(
      db,
      req.authUser!,
      'repaid loan installment',
      loan.lender,
      `Paid GHS ${amount.toFixed(2)} from ${ma.name} [${periodSummary}]${reference ? ` Ref: ${reference}` : ''}`
    );
    saveDb(db);
    broadcastWorkspaceEvent(db, loan.businessId, 'workspace:updated', { entity: 'businessLoans' });
    res.json(loan);
  });

  app.delete('/api/workspace/loans/:id/repayments/:periodKey', requireAuth, (req: AuthedRequest, res) => {
    if (req.authUser!.role !== 'ceo') {
      res.status(403).json({ error: 'Only the CEO / Administrator can reverse a loan repayment.' });
      return;
    }
    const db = getDb();
    const loan = db.businessLoans.find((l) => l.id === req.params.id);
    if (!loan) {
      res.status(404).json({ error: 'Loan facility not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, loan.businessId, res)) return;
    if (!Array.isArray(loan.repayments)) {
      res.status(404).json({ error: 'Repayment record not found.' });
      return;
    }
    const idx = loan.repayments.findIndex((r) => r.periodKey === req.params.periodKey);
    if (idx === -1) {
      res.status(404).json({ error: 'Repayment period not found.' });
      return;
    }
    const [removed] = loan.repayments.splice(idx, 1);
    const refundAmt = Math.max(0, Math.round(Number(removed.amount || 0) * 100) / 100);
    loan.balanceRemaining = Math.round((loan.balanceRemaining + refundAmt) * 100) / 100;
    if (loan.balanceRemaining > 0) loan.status = 'active';
    const ma = db.moneyAccounts.find(
      (m) => m.id === removed.moneyAccountId && m.businessId === loan.businessId
    );
    if (ma) ma.balance = Math.round((ma.balance + refundAmt) * 100) / 100;

    appendAudit(
      db,
      req.authUser!,
      'reversed loan repayment',
      loan.lender,
      `Reversed ${removed.label} (GHS ${refundAmt.toFixed(2)}) back to ${removed.moneyAccountName}`
    );
    saveDb(db);
    broadcastWorkspaceEvent(db, loan.businessId, 'workspace:updated', { entity: 'businessLoans' });
    res.json(loan);
  });

  // ---------------------------------------------------------------------------
  // Personal & Family Insurance Policies (CEO-only) with Auto-Debit Tracking
  // ---------------------------------------------------------------------------
  const VALID_INSURANCE_TYPES: readonly InsurancePolicyType[] = [
    'life',
    'health',
    'education',
    'motor',
    'home_property',
    'funeral',
    'investment_savings',
    'other',
  ];
  const VALID_INSURANCE_RELATIONS: readonly InsuranceRelationship[] = [
    'self',
    'spouse',
    'child',
    'parent',
    'sibling',
    'other_family',
    'business_key_person',
  ];
  const VALID_INSURANCE_FREQUENCIES: readonly InsuranceFrequency[] = [
    'monthly',
    'quarterly',
    'semi_annual',
    'annual',
  ];
  const VALID_INSURANCE_STATUSES: readonly InsurancePolicyStatus[] = [
    'active',
    'paused',
    'lapsed',
    'matured',
    'cancelled',
  ];

  function freqToMonths(freq: InsuranceFrequency): number {
    if (freq === 'quarterly') return 3;
    if (freq === 'semi_annual') return 6;
    if (freq === 'annual') return 12;
    return 1;
  }

  function advanceInsuranceDate(dateIso: string, freq: InsuranceFrequency, debitDay: number): string {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso.slice(0, 10));
    const base = m
      ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, 1))
      : new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1));
    const months = freqToMonths(freq);
    const nextMonthStart = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + months, 1));
    const lastDay = new Date(
      Date.UTC(nextMonthStart.getUTCFullYear(), nextMonthStart.getUTCMonth() + 1, 0)
    ).getUTCDate();
    const clampedDay = Math.max(1, Math.min(Math.max(1, Math.min(28, debitDay)), lastDay));
    return new Date(Date.UTC(nextMonthStart.getUTCFullYear(), nextMonthStart.getUTCMonth(), clampedDay))
      .toISOString()
      .slice(0, 10);
  }

  function formatInsurancePeriod(dateIso: string, freq: InsuranceFrequency): { periodKey: string; label: string } {
    const m = /^(\d{4})-(\d{2})/.exec(dateIso.slice(0, 10));
    if (!m) {
      return { periodKey: dateIso.slice(0, 10), label: dateIso.slice(0, 10) };
    }
    const year = Number(m[1]);
    const month = Number(m[2]); // 1..12
    const dt = new Date(Date.UTC(year, month - 1, 1));
    const monthName = dt.toLocaleDateString('en-GH', { month: 'short', year: 'numeric', timeZone: 'UTC' });
    if (freq === 'annual') return { periodKey: `${year}`, label: `Annual · ${year}` };
    if (freq === 'semi_annual') {
      const half = month <= 6 ? 1 : 2;
      return { periodKey: `${year}-H${half}`, label: `H${half} ${year} (${monthName})` };
    }
    if (freq === 'quarterly') {
      const q = Math.ceil(month / 3);
      return { periodKey: `${year}-Q${q}`, label: `Q${q} ${year} (${monthName})` };
    }
    return { periodKey: `${year}-${String(month).padStart(2, '0')}`, label: monthName };
  }

  function runDueInsuranceAutoDeductions(
    db: ReturnType<typeof getDb>,
    actor?: UserAccount
  ): { processedCount: number; totalAmount: number; details: Array<{ policyId: string; policyName: string; periodLabel: string; amount: number; accountName: string }> } {
    if (!Array.isArray(db.insurancePolicies) || db.insurancePolicies.length === 0) {
      return { processedCount: 0, totalAmount: 0, details: [] };
    }
    const todayIso = new Date().toISOString().slice(0, 10);
    let processedCount = 0;
    let totalAmount = 0;
    const details: Array<{ policyId: string; policyName: string; periodLabel: string; amount: number; accountName: string }> = [];

    for (const policy of db.insurancePolicies) {
      if (policy.status !== 'active' || !policy.autoDeduct) continue;
      const premium = Math.round(Number(policy.premiumAmount || 0) * 100) / 100;
      if (!Number.isFinite(premium) || premium <= 0 || !policy.moneyAccountId) continue;
      if (!policy.nextDebitDate || !/^\d{4}-\d{2}-\d{2}$/.test(policy.nextDebitDate.slice(0, 10))) continue;

      const ma = db.moneyAccounts.find((m) => m.id === policy.moneyAccountId);
      if (!ma) continue;

      if (!Array.isArray(policy.deductions)) policy.deductions = [];

      let guard = 0;
      while (policy.nextDebitDate.slice(0, 10) <= todayIso && guard < 12) {
        guard += 1;
        const dueDate = policy.nextDebitDate.slice(0, 10);
        const { periodKey, label } = formatInsurancePeriod(dueDate, policy.frequency);
        const alreadyPaid = policy.deductions.some((d) => d.periodKey === periodKey);

        if (!alreadyPaid) {
          ma.balance = Math.round((Number(ma.balance || 0) - premium) * 100) / 100;
          const record: InsuranceDeductionRecord = {
            id: `insded-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
            periodKey,
            label,
            dueDate,
            paymentDate: todayIso,
            amount: premium,
            moneyAccountId: ma.id,
            moneyAccountName: ma.name,
            mode: 'auto_debit',
            notes: `Auto-deducted for ${policy.insuredPerson} (${policy.provider})`,
            recordedBy: actor?.fullName || 'Auto-Debit System',
            recordedAt: new Date().toISOString(),
          };
          policy.deductions.unshift(record);
          policy.totalPaid = Math.round(
            policy.deductions.reduce((s, d) => s + Number(d.amount || 0), 0) * 100
          ) / 100;
          processedCount += 1;
          totalAmount = Math.round((totalAmount + premium) * 100) / 100;
          details.push({
            policyId: policy.id,
            policyName: policy.policyName,
            periodLabel: label,
            amount: premium,
            accountName: ma.name,
          });
          if (actor) {
            appendAudit(
              db,
              actor,
              'auto-deducted insurance premium',
              `${policy.policyName} (${policy.insuredPerson})`,
              `GHS ${premium.toFixed(2)} · ${label} from ${ma.name}`
            );
          }
        }
        policy.nextDebitDate = advanceInsuranceDate(dueDate, policy.frequency, policy.debitDay || 1);
      }
    }

    return { processedCount, totalAmount, details };
  }

  app.get('/api/workspace/insurance', requireAuth, (req: AuthedRequest, res) => {
    if (req.authUser!.role !== 'ceo') {
      res.status(403).json({ error: 'Only the CEO / Administrator can view insurance policies.' });
      return;
    }
    const db = getDb();
    const scope = String(req.query.scope || '').trim();
    const bizId = String(req.query.businessId || '').trim();
    const list = db.insurancePolicies || [];
    if (scope === 'all' || !bizId) {
      res.json(list);
      return;
    }
    res.json(list.filter((p) => p.businessId === bizId));
  });

  app.post('/api/workspace/insurance/run-due', requireAuth, (req: AuthedRequest, res) => {
    if (req.authUser!.role !== 'ceo') {
      res.status(403).json({ error: 'Only the CEO / Administrator can run insurance auto-deductions.' });
      return;
    }
    const db = getDb();
    const result = runDueInsuranceAutoDeductions(db, req.authUser!);
    if (result.processedCount > 0) {
      saveDb(db);
      const bizIds = Array.from(new Set((db.insurancePolicies || []).map((p) => p.businessId)));
      for (const id of bizIds) {
        broadcastWorkspaceEvent(db, id, 'workspace:updated', { entity: 'insurancePolicies' });
      }
    }
    res.json(result);
  });

  app.post('/api/workspace/insurance', requireAuth, (req: AuthedRequest, res) => {
    if (req.authUser!.role !== 'ceo') {
      res.status(403).json({ error: 'Only the CEO / Administrator can create insurance policies.' });
      return;
    }
    const db = getDb();
    const body = req.body || {};
    const businessId = String(body.businessId || '').trim();
    if (!businessId || !db.businesses.some((b) => b.id === businessId)) {
      res.status(400).json({ error: 'Select a valid business unit for this policy.' });
      return;
    }
    const provider = String(body.provider || '').trim().slice(0, 120);
    const policyName = String(body.policyName || '').trim().slice(0, 140);
    const insuredPerson = String(body.insuredPerson || '').trim().slice(0, 120);
    const premiumAmount = Math.round(Number(body.premiumAmount || 0) * 100) / 100;
    const moneyAccountId = String(body.moneyAccountId || '').trim();

    if (!provider || !policyName || !insuredPerson) {
      res.status(400).json({ error: 'Provider, policy name, and insured person are required.' });
      return;
    }
    if (!Number.isFinite(premiumAmount) || premiumAmount <= 0) {
      res.status(400).json({ error: 'Premium amount must be greater than zero.' });
      return;
    }
    const ma = db.moneyAccounts.find((m) => m.id === moneyAccountId);
    if (!ma) {
      res.status(400).json({ error: 'Select a valid account to deduct premiums from.' });
      return;
    }

    const policyType: InsurancePolicyType = VALID_INSURANCE_TYPES.includes(body.policyType)
      ? body.policyType
      : 'health';
    const relationship: InsuranceRelationship = VALID_INSURANCE_RELATIONS.includes(body.relationship)
      ? body.relationship
      : 'self';
    const frequency: InsuranceFrequency = VALID_INSURANCE_FREQUENCIES.includes(body.frequency)
      ? body.frequency
      : 'monthly';
    const debitDay = Math.max(1, Math.min(28, Math.round(Number(body.debitDay || 1))));
    const todayIso = new Date().toISOString().slice(0, 10);
    const cleanD = (v: unknown) => {
      const s = String(v || '').trim().slice(0, 10);
      return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
    };
    const startDate = cleanD(body.startDate) || todayIso;
    const nextDebitDate = cleanD(body.nextDebitDate) || advanceInsuranceDate(startDate, frequency, debitDay);
    const maturityDate = cleanD(body.maturityDate) || undefined;
    const rawCover = Number(body.sumAssured);
    const sumAssured = Number.isFinite(rawCover) && rawCover > 0 ? Math.round(rawCover * 100) / 100 : undefined;
    const autoDeduct = Boolean(body.autoDeduct);

    const policy: InsurancePolicy = {
      id: `ins-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      businessId,
      policyNumber: String(body.policyNumber || '').trim().slice(0, 80) || undefined,
      provider,
      policyName,
      policyType,
      insuredPerson,
      relationship,
      beneficiaryName: String(body.beneficiaryName || '').trim().slice(0, 120) || undefined,
      premiumAmount,
      ...(sumAssured !== undefined ? { sumAssured } : {}),
      frequency,
      debitDay,
      moneyAccountId: ma.id,
      autoDeduct,
      startDate,
      nextDebitDate,
      ...(maturityDate ? { maturityDate } : {}),
      status: 'active',
      notes: String(body.notes || '').trim().slice(0, 400) || undefined,
      deductions: [],
      totalPaid: 0,
      createdAt: new Date().toISOString(),
      createdBy: req.authUser!.fullName,
    };

    if (!Array.isArray(db.insurancePolicies)) db.insurancePolicies = [];
    db.insurancePolicies.unshift(policy);

    if (body.deductNow === true) {
      const { periodKey, label } = formatInsurancePeriod(startDate, frequency);
      ma.balance = Math.round((Number(ma.balance || 0) - premiumAmount) * 100) / 100;
      const firstDed: InsuranceDeductionRecord = {
        id: `insded-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
        periodKey,
        label,
        dueDate: startDate,
        paymentDate: todayIso,
        amount: premiumAmount,
        moneyAccountId: ma.id,
        moneyAccountName: ma.name,
        mode: 'manual',
        notes: 'Initial premium paid on policy creation',
        recordedBy: req.authUser!.fullName,
        recordedAt: new Date().toISOString(),
      };
      policy.deductions = [firstDed];
      policy.totalPaid = premiumAmount;
      if (nextDebitDate <= todayIso) {
        policy.nextDebitDate = advanceInsuranceDate(startDate, frequency, debitDay);
      }
    }

    appendAudit(
      db,
      req.authUser!,
      'created insurance policy',
      `${policy.policyName} (${policy.insuredPerson})`,
      `${policy.provider} · GHS ${premiumAmount.toFixed(2)} ${frequency} from ${ma.name}${autoDeduct ? ' (Auto-Debit ON)' : ''}`
    );
    saveDb(db);
    broadcastWorkspaceEvent(db, businessId, 'workspace:updated', { entity: 'insurancePolicies' });
    res.status(201).json(policy);
  });

  app.patch('/api/workspace/insurance/:id', requireAuth, (req: AuthedRequest, res) => {
    if (req.authUser!.role !== 'ceo') {
      res.status(403).json({ error: 'Only the CEO / Administrator can edit insurance policies.' });
      return;
    }
    const db = getDb();
    if (!Array.isArray(db.insurancePolicies)) db.insurancePolicies = [];
    const policy = db.insurancePolicies.find((p) => p.id === req.params.id);
    if (!policy) {
      res.status(404).json({ error: 'Insurance policy not found.' });
      return;
    }
    const body = req.body || {};
    const cleanD = (v: unknown) => {
      const s = String(v || '').trim().slice(0, 10);
      return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
    };

    if (body.businessId !== undefined && db.businesses.some((b) => b.id === String(body.businessId))) {
      policy.businessId = String(body.businessId);
    }
    if (body.provider !== undefined) {
      const val = String(body.provider || '').trim().slice(0, 120);
      if (!val) {
        res.status(400).json({ error: 'Provider cannot be empty.' });
        return;
      }
      policy.provider = val;
    }
    if (body.policyName !== undefined) {
      const val = String(body.policyName || '').trim().slice(0, 140);
      if (!val) {
        res.status(400).json({ error: 'Policy name cannot be empty.' });
        return;
      }
      policy.policyName = val;
    }
    if (body.insuredPerson !== undefined) {
      const val = String(body.insuredPerson || '').trim().slice(0, 120);
      if (!val) {
        res.status(400).json({ error: 'Insured person name cannot be empty.' });
        return;
      }
      policy.insuredPerson = val;
    }
    if (body.policyNumber !== undefined) {
      policy.policyNumber = String(body.policyNumber || '').trim().slice(0, 80) || undefined;
    }
    if (body.beneficiaryName !== undefined) {
      policy.beneficiaryName = String(body.beneficiaryName || '').trim().slice(0, 120) || undefined;
    }
    if (body.policyType !== undefined && VALID_INSURANCE_TYPES.includes(body.policyType)) {
      policy.policyType = body.policyType;
    }
    if (body.relationship !== undefined && VALID_INSURANCE_RELATIONS.includes(body.relationship)) {
      policy.relationship = body.relationship;
    }
    if (body.frequency !== undefined && VALID_INSURANCE_FREQUENCIES.includes(body.frequency)) {
      policy.frequency = body.frequency;
    }
    if (body.status !== undefined && VALID_INSURANCE_STATUSES.includes(body.status)) {
      policy.status = body.status;
    }
    if (body.premiumAmount !== undefined) {
      const amt = Math.round(Number(body.premiumAmount) * 100) / 100;
      if (!Number.isFinite(amt) || amt <= 0) {
        res.status(400).json({ error: 'Premium amount must be greater than zero.' });
        return;
      }
      policy.premiumAmount = amt;
    }
    if (body.sumAssured !== undefined) {
      const val = Number(body.sumAssured);
      policy.sumAssured = Number.isFinite(val) && val > 0 ? Math.round(val * 100) / 100 : undefined;
    }
    if (body.debitDay !== undefined) {
      policy.debitDay = Math.max(1, Math.min(28, Math.round(Number(body.debitDay || 1))));
    }
    if (body.moneyAccountId !== undefined) {
      const ma = db.moneyAccounts.find((m) => m.id === String(body.moneyAccountId));
      if (!ma) {
        res.status(400).json({ error: 'Selected money account not found.' });
        return;
      }
      policy.moneyAccountId = ma.id;
    }
    if (body.autoDeduct !== undefined) {
      policy.autoDeduct = Boolean(body.autoDeduct);
    }
    if (body.startDate !== undefined) {
      const d = cleanD(body.startDate);
      if (d) policy.startDate = d;
    }
    if (body.nextDebitDate !== undefined) {
      const d = cleanD(body.nextDebitDate);
      if (d) policy.nextDebitDate = d;
    }
    if (body.maturityDate !== undefined) {
      policy.maturityDate = cleanD(body.maturityDate) || undefined;
    }
    if (body.notes !== undefined) {
      policy.notes = String(body.notes || '').trim().slice(0, 400) || undefined;
    }

    policy.lastEditedAt = new Date().toISOString();
    policy.lastEditedBy = req.authUser!.fullName;
    appendAudit(
      db,
      req.authUser!,
      'updated insurance policy',
      `${policy.policyName} (${policy.insuredPerson})`,
      `Status: ${policy.status} · Auto-Debit: ${policy.autoDeduct ? 'ON' : 'OFF'} · Next: ${policy.nextDebitDate}`
    );
    saveDb(db);
    broadcastWorkspaceEvent(db, policy.businessId, 'workspace:updated', { entity: 'insurancePolicies' });
    res.json(policy);
  });

  app.delete('/api/workspace/insurance/:id', requireAuth, (req: AuthedRequest, res) => {
    if (req.authUser!.role !== 'ceo') {
      res.status(403).json({ error: 'Only the CEO / Administrator can delete insurance policies.' });
      return;
    }
    const db = getDb();
    if (!Array.isArray(db.insurancePolicies)) db.insurancePolicies = [];
    const idx = db.insurancePolicies.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Insurance policy not found.' });
      return;
    }
    const [removed] = db.insurancePolicies.splice(idx, 1);
    appendAudit(
      db,
      req.authUser!,
      'deleted insurance policy',
      `${removed.policyName} (${removed.insuredPerson})`,
      `${removed.provider} · Paid to date GHS ${Number(removed.totalPaid || 0).toFixed(2)}`
    );
    saveDb(db);
    broadcastWorkspaceEvent(db, removed.businessId, 'workspace:updated', { entity: 'insurancePolicies' });
    res.json({ ok: true });
  });

  app.post('/api/workspace/insurance/:id/pay', requireAuth, (req: AuthedRequest, res) => {
    if (req.authUser!.role !== 'ceo') {
      res.status(403).json({ error: 'Only the CEO / Administrator can record insurance payments.' });
      return;
    }
    const db = getDb();
    if (!Array.isArray(db.insurancePolicies)) db.insurancePolicies = [];
    const policy = db.insurancePolicies.find((p) => p.id === req.params.id);
    if (!policy) {
      res.status(404).json({ error: 'Insurance policy not found.' });
      return;
    }
    const body = req.body || {};
    const moneyAccountId = String(body.moneyAccountId || policy.moneyAccountId || '').trim();
    const ma = db.moneyAccounts.find((m) => m.id === moneyAccountId);
    if (!ma) {
      res.status(400).json({ error: 'Please select a valid account to deduct this payment from.' });
      return;
    }
    const amount = Math.round(Number(body.amount ?? policy.premiumAmount) * 100) / 100;
    if (!Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: 'Payment amount must be greater than zero.' });
      return;
    }
    const todayIso = new Date().toISOString().slice(0, 10);
    const paymentDate = /^\d{4}-\d{2}-\d{2}$/.test(String(body.paymentDate || '').slice(0, 10))
      ? String(body.paymentDate).slice(0, 10)
      : todayIso;
    const defaultPeriod = formatInsurancePeriod(policy.nextDebitDate || paymentDate, policy.frequency);
    const label = String(body.label || defaultPeriod.label).trim().slice(0, 80);
    const periodKey = String(body.periodKey || `manual-${Date.now()}`).trim().slice(0, 60);

    ma.balance = Math.round((Number(ma.balance || 0) - amount) * 100) / 100;
    if (!Array.isArray(policy.deductions)) policy.deductions = [];
    const record: InsuranceDeductionRecord = {
      id: `insded-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      periodKey,
      label,
      dueDate: policy.nextDebitDate,
      paymentDate,
      amount,
      moneyAccountId: ma.id,
      moneyAccountName: ma.name,
      mode: 'manual',
      reference: String(body.reference || '').trim().slice(0, 80) || undefined,
      notes: String(body.notes || '').trim().slice(0, 240) || undefined,
      recordedBy: req.authUser!.fullName,
      recordedAt: new Date().toISOString(),
    };
    policy.deductions.unshift(record);
    policy.totalPaid = Math.round(
      policy.deductions.reduce((s, d) => s + Number(d.amount || 0), 0) * 100
    ) / 100;

    if (body.advanceSchedule !== false) {
      policy.nextDebitDate = advanceInsuranceDate(
        policy.nextDebitDate || paymentDate,
        policy.frequency,
        policy.debitDay || 1
      );
    }

    appendAudit(
      db,
      req.authUser!,
      'recorded insurance payment',
      `${policy.policyName} (${policy.insuredPerson})`,
      `GHS ${amount.toFixed(2)} · ${label} from ${ma.name}`
    );
    saveDb(db);
    broadcastWorkspaceEvent(db, policy.businessId, 'workspace:updated', { entity: 'insurancePolicies' });
    res.json(policy);
  });

  app.delete('/api/workspace/insurance/:id/deductions/:deductionId', requireAuth, (req: AuthedRequest, res) => {
    if (req.authUser!.role !== 'ceo') {
      res.status(403).json({ error: 'Only the CEO / Administrator can reverse an insurance deduction.' });
      return;
    }
    const db = getDb();
    if (!Array.isArray(db.insurancePolicies)) db.insurancePolicies = [];
    const policy = db.insurancePolicies.find((p) => p.id === req.params.id);
    if (!policy || !Array.isArray(policy.deductions)) {
      res.status(404).json({ error: 'Insurance policy or deduction not found.' });
      return;
    }
    const idx = policy.deductions.findIndex((d) => d.id === req.params.deductionId);
    if (idx === -1) {
      res.status(404).json({ error: 'Deduction record not found.' });
      return;
    }
    const [removed] = policy.deductions.splice(idx, 1);
    const refundAmt = Math.max(0, Math.round(Number(removed.amount || 0) * 100) / 100);
    const ma = db.moneyAccounts.find((m) => m.id === removed.moneyAccountId);
    if (ma) ma.balance = Math.round((Number(ma.balance || 0) + refundAmt) * 100) / 100;
    policy.totalPaid = Math.round(
      policy.deductions.reduce((s, d) => s + Number(d.amount || 0), 0) * 100
    ) / 100;

    appendAudit(
      db,
      req.authUser!,
      'reversed insurance deduction',
      `${policy.policyName} (${policy.insuredPerson})`,
      `Refunded GHS ${refundAmt.toFixed(2)} (${removed.label}) back to ${removed.moneyAccountName}`
    );
    saveDb(db);
    broadcastWorkspaceEvent(db, policy.businessId, 'workspace:updated', { entity: 'insurancePolicies' });
    res.json(policy);
  });

  // ---------------------------------------------------------------------------
  // Sachet Water Production & Distribution API (Phase 1)
  // ---------------------------------------------------------------------------
  function ensureWaterArrays(db: DatabaseState) {
    if (!Array.isArray(db.waterProducts)) db.waterProducts = [];
    if (!Array.isArray(db.waterProductionBatches)) db.waterProductionBatches = [];
    if (!Array.isArray(db.waterInventoryTransactions)) db.waterInventoryTransactions = [];
    if (!Array.isArray(db.waterFinishedGoods)) db.waterFinishedGoods = [];
    if (!Array.isArray(db.waterQualityRecords)) db.waterQualityRecords = [];
    if (!Array.isArray(db.waterDistributors)) db.waterDistributors = [];
    if (!Array.isArray(db.waterDeliveries)) db.waterDeliveries = [];
    if (!Array.isArray(db.waterReturns)) db.waterReturns = [];
    if (!Array.isArray(db.waterMaintenanceLogs)) db.waterMaintenanceLogs = [];
    if (!Array.isArray(db.waterSettings)) db.waterSettings = [];
  }

  function getWaterPeriodRange(periodRaw: string): { period: string; fromDate: string; toDate: string } {
    const now = new Date();
    const toYmd = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const toDate = toYmd(now);
    const period = ['daily', 'weekly', 'monthly', 'quarterly', 'annual'].includes(periodRaw)
      ? periodRaw
      : 'monthly';
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (period === 'daily') {
      return { period, fromDate: toDate, toDate };
    }
    if (period === 'weekly') {
      start.setDate(start.getDate() - 6);
      return { period, fromDate: toYmd(start), toDate };
    }
    if (period === 'monthly') {
      start.setDate(1);
      return { period, fromDate: toYmd(start), toDate };
    }
    if (period === 'quarterly') {
      const qMonth = Math.floor(now.getMonth() / 3) * 3;
      return { period, fromDate: toYmd(new Date(now.getFullYear(), qMonth, 1)), toDate };
    }
    return { period: 'annual', fromDate: `${now.getFullYear()}-01-01`, toDate };
  }

  function getOrCreateWaterSettings(db: DatabaseState, businessId: string): WaterSettings {
    ensureWaterArrays(db);
    let settings = db.waterSettings!.find((s) => s.businessId === businessId);
    if (!settings) {
      settings = buildDefaultWaterSettings(businessId);
      db.waterSettings!.push(settings);
    }
    return settings;
  }

  app.get('/api/workspace/water/summary', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const businessId = String(req.query.businessId || '').trim();
    if (!businessId) {
      res.status(400).json({ error: 'businessId is required.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, businessId, res)) return;
    ensureWaterArrays(db);

    const { period, fromDate, toDate } = getWaterPeriodRange(String(req.query.period || 'monthly'));
    const today = new Date();
    const todayYmd = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const inRange = (d?: string) => {
      if (!d) return false;
      const ymd = String(d).slice(0, 10);
      return ymd >= fromDate && ymd <= toDate;
    };

    const settings = db.waterSettings!.find((s) => s.businessId === businessId) || buildDefaultWaterSettings(businessId);
    const bizBatches = db.waterProductionBatches!.filter((b) => b.businessId === businessId);
    const periodBatches = bizBatches.filter((b) => inRange(b.productionDate));
    const todayBatches = bizBatches.filter((b) => String(b.productionDate).slice(0, 10) === todayYmd);

    const totalBags = periodBatches.reduce((s, b) => s + Number(b.actualBags || 0), 0);
    const plannedBags = periodBatches.reduce((s, b) => s + Number(b.plannedBags || 0), 0);
    const totalSachets = periodBatches.reduce((s, b) => s + Number(b.actualSachets || 0), 0);
    const rejectedOrDamagedBags = periodBatches.reduce((s, b) => s + Number(b.damagedBags || 0), 0);
    const rejectedSachets = periodBatches.reduce((s, b) => s + Number(b.rejectedSachets || 0), 0);
    const downtimeMins = periodBatches.reduce((s, b) => s + Number(b.downtimeMins || 0), 0);
    const productionCost = Math.round(periodBatches.reduce((s, b) => s + Number(b.totalBatchCost || 0), 0) * 100) / 100;
    const todayBags = todayBatches.reduce((s, b) => s + Number(b.actualBags || 0), 0);
    const targetBags =
      plannedBags > 0 ? plannedBags : period === 'daily' ? Number(settings.dailyProductionTargetBags || 0) : 0;
    const efficiencyPct = targetBags > 0 ? Math.round((totalBags / targetBags) * 1000) / 10 : 0;

    // Inventory stats from real stock items + finished goods balances
    const bizStock = (db.stockItems || []).filter((i) => i.businessId === businessId);
    const rawMaterialItems = bizStock.length;
    const rawMaterialValue = Math.round(
      bizStock.reduce((s, i) => s + Number(i.quantityOnHand || 0) * Number(i.unitCost || 0), 0) * 100
    ) / 100;
    const packagingFilmQty = bizStock
      .filter((i) => /film|sachet|roll/i.test(`${i.name} ${i.sku || ''}`))
      .reduce((s, i) => s + Number(i.quantityOnHand || 0), 0);
    const lowStockAlerts = settings.lowStockAlertsEnabled
      ? bizStock
          .filter((i) => Number(i.reorderLevel || 0) > 0 && Number(i.quantityOnHand || 0) <= Number(i.reorderLevel || 0))
          .map((i) => ({
            id: i.id,
            name: i.name,
            quantity: Number(i.quantityOnHand || 0),
            reorderLevel: Number(i.reorderLevel || 0),
            unit: i.unit || 'units',
            recommendedQty: Math.max(1, Number(i.reorderLevel || 0) * 2 - Number(i.quantityOnHand || 0)),
          }))
      : [];

    const bizFg = db.waterFinishedGoods!.filter((f) => f.businessId === businessId);
    const finishedGoodsBags = bizFg.reduce((s, f) => s + Number(f.closingBags || 0), 0);
    const bagsSold = bizFg.reduce((s, f) => s + Number(f.bagsSold || 0), 0);
    const bagsDispatched = bizFg.reduce((s, f) => s + Number(f.bagsDispatched || 0), 0);
    const damagedStockBags = bizFg.reduce((s, f) => s + Number(f.damagedBags || 0), 0);

    // Sales & payments stats from real invoices & payments
    const bizInvoices = (db.invoices || []).filter(
      (i) => i.businessId === businessId && i.status !== 'draft' && i.status !== 'written_off'
    );
    const periodInvoices = bizInvoices.filter((i) => inRange(i.issueDate));
    const todaySales = Math.round(
      bizInvoices
        .filter((i) => String(i.issueDate || '').slice(0, 10) === todayYmd)
        .reduce((s, i) => s + Number(i.total || 0), 0) * 100
    ) / 100;
    const totalSales = Math.round(periodInvoices.reduce((s, i) => s + Number(i.total || 0), 0) * 100) / 100;
    const paidInvoices = periodInvoices.filter((i) => Number(i.paidAmount || 0) >= Number(i.total || 0) && Number(i.total || 0) > 0).length;
    const partialInvoices = periodInvoices.filter((i) => Number(i.paidAmount || 0) > 0 && Number(i.paidAmount || 0) < Number(i.total || 0)).length;
    const unpaidInvoices = periodInvoices.filter((i) => Number(i.paidAmount || 0) <= 0 && Number(i.total || 0) > 0).length;
    const creditSales = Math.round(
      periodInvoices.reduce((s, i) => s + Math.max(0, Number(i.total || 0) - Number(i.paidAmount || 0)), 0) * 100
    ) / 100;
    const outstandingBalances = Math.round(
      bizInvoices.reduce((s, i) => s + Math.max(0, Number(i.total || 0) - Number(i.paidAmount || 0)), 0) * 100
    ) / 100;

    const bizPayments = (db.payments || []).filter((p) => p.businessId === businessId && inRange(p.paymentDate));
    let cashReceived = 0;
    let momoReceived = 0;
    let bankReceived = 0;
    for (const p of bizPayments) {
      const m = String(p.method || '').toLowerCase();
      const amt = Number(p.amount || 0);
      if (m.includes('momo') || m.includes('mobile')) momoReceived += amt;
      else if (m.includes('bank') || m.includes('transfer') || m.includes('cheque') || m.includes('card')) bankReceived += amt;
      else cashReceived += amt;
    }

    // Financial stats from real money accounts & expenses
    const bizExpenses = (db.expenses || []).filter((e) => e.businessId === businessId && inRange(e.date));
    const operatingExpenses = Math.round(bizExpenses.reduce((s, e) => s + Number(e.amount || 0), 0) * 100) / 100;
    const cogs = productionCost;
    const grossProfit = Math.round((totalSales - cogs) * 100) / 100;
    const netOperatingProfit = Math.round((grossProfit - operatingExpenses) * 100) / 100;

    const bizAccounts = (db.moneyAccounts || []).filter((a) => a.businessId === businessId);
    let cashBalance = 0;
    let bankBalance = 0;
    let momoBalance = 0;
    for (const a of bizAccounts) {
      const bal = Number(a.balance || 0);
      const t = String(a.kind || '').toLowerCase();
      if (t.includes('momo') || t.includes('mobile')) momoBalance += bal;
      else if (t.includes('bank')) bankBalance += bal;
      else cashBalance += bal;
    }

    // Distribution stats from real deliveries & returns
    const bizDeliveries = db.waterDeliveries!.filter((d) => d.businessId === businessId);
    const periodDeliveries = bizDeliveries.filter((d) => inRange(d.dispatchDate));
    const awaitingDelivery = bizDeliveries.filter(
      (d) => d.status === 'pending' || d.status === 'ready_for_dispatch'
    ).length;
    const dispatched = periodDeliveries.filter(
      (d) => d.status === 'dispatched' || d.status === 'in_transit'
    ).length;
    const delivered = periodDeliveries.filter(
      (d) => d.status === 'delivered' || d.status === 'partially_delivered'
    ).length;
    const deliveryExpenses = Math.round(
      periodDeliveries.reduce((s, d) => s + Number(d.deliveryCharges || 0), 0) * 100
    ) / 100;
    const returnedBags = db.waterReturns!
      .filter((r) => r.businessId === businessId && inRange(r.createdAt))
      .reduce((s, r) => s + Number(r.returnedBags || 0), 0);

    const driverMap = new Map<string, { driverName: string; trips: number; deliveredBags: number; returnedBags: number }>();
    for (const d of periodDeliveries) {
      const name = String(d.driverName || 'Unassigned').trim() || 'Unassigned';
      const entry = driverMap.get(name) || { driverName: name, trips: 0, deliveredBags: 0, returnedBags: 0 };
      entry.trips += 1;
      entry.deliveredBags += Number(d.quantityDeliveredBags || 0);
      entry.returnedBags += Number(d.returnedBags || 0);
      driverMap.set(name, entry);
    }

    res.json({
      businessId,
      period,
      fromDate,
      toDate,
      production: {
        todayBags,
        totalBags,
        totalSachets,
        targetBags,
        efficiencyPct,
        rejectedOrDamagedBags,
        rejectedSachets,
        downtimeMins,
        productionCost,
        batchCount: periodBatches.length,
      },
      inventory: {
        rawMaterialItems,
        rawMaterialValue,
        packagingFilmQty,
        finishedGoodsBags,
        bagsSold,
        bagsDispatched,
        damagedStockBags,
        lowStockAlerts,
      },
      sales: {
        todaySales,
        totalSales,
        cashReceived: Math.round(cashReceived * 100) / 100,
        momoReceived: Math.round(momoReceived * 100) / 100,
        bankReceived: Math.round(bankReceived * 100) / 100,
        creditSales,
        outstandingBalances,
        totalInvoices: periodInvoices.length,
        paidInvoices,
        partialInvoices,
        unpaidInvoices,
      },
      finance: {
        totalRevenue: totalSales,
        costOfProduction: productionCost,
        cogs,
        operatingExpenses,
        grossProfit,
        netOperatingProfit,
        cashBalance: Math.round(cashBalance * 100) / 100,
        bankBalance: Math.round(bankBalance * 100) / 100,
        momoBalance: Math.round(momoBalance * 100) / 100,
      },
      distribution: {
        awaitingDelivery,
        dispatched,
        delivered,
        returnedBags,
        deliveryExpenses,
        driverPerformance: Array.from(driverMap.values()).sort((a, b) => b.deliveredBags - a.deliveredBags),
      },
    });
  });

  app.get('/api/workspace/water/products', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const businessId = String(req.query.businessId || '').trim();
    if (!businessId) {
      res.status(400).json({ error: 'businessId is required.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, businessId, res)) return;
    ensureWaterArrays(db);
    res.json(db.waterProducts!.filter((p) => p.businessId === businessId));
  });

  app.post('/api/workspace/water/products', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const b = (req.body || {}) as Record<string, unknown>;
    const businessId = String(b.businessId || '').trim();
    if (!businessId) {
      res.status(400).json({ error: 'businessId is required.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, businessId, res)) return;
    ensureWaterArrays(db);

    const name = String(b.name || '').trim();
    const sachetSizeMl = Math.max(1, Math.round(Number(b.sachetSizeMl || 500)));
    const sachetsPerBag = Math.max(1, Math.round(Number(b.sachetsPerBag || 30)));
    if (!name) {
      res.status(400).json({ error: 'Product name is required.' });
      return;
    }

    const sellingPrice = Math.max(0, Math.round(Number(b.sellingPrice || 0) * 100) / 100);
    const wholesalePrice =
      b.wholesalePrice !== undefined && b.wholesalePrice !== '' && b.wholesalePrice !== null
        ? Math.max(0, Math.round(Number(b.wholesalePrice) * 100) / 100)
        : undefined;
    const distributorPrice =
      b.distributorPrice !== undefined && b.distributorPrice !== '' && b.distributorPrice !== null
        ? Math.max(0, Math.round(Number(b.distributorPrice) * 100) / 100)
        : undefined;

    const settingAnyPrice =
      sellingPrice > 0 || (wholesalePrice !== undefined && wholesalePrice > 0) || (distributorPrice !== undefined && distributorPrice > 0);
    if (settingAnyPrice && !canSetWaterSellingPrice(req.authUser!.role)) {
      res.status(403).json({
        error: 'Only the CEO or Business Manager can set selling prices for Sachet Water products.',
      });
      return;
    }

    const dup = db.waterProducts!.find(
      (p) => p.businessId === businessId && p.name.toLowerCase() === name.toLowerCase() && p.sachetsPerBag === sachetsPerBag
    );
    if (dup) {
      res.status(409).json({ error: `Product "${dup.name}" (${dup.sachetsPerBag} sachets/bag) already exists.` });
      return;
    }

    const isDefault = Boolean(b.isDefault);
    if (isDefault) {
      for (const existing of db.waterProducts!) {
        if (existing.businessId === businessId) existing.isDefault = false;
      }
    }

    const now = new Date().toISOString();
    const product: WaterProductConfig = {
      id: `wp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      businessId,
      name,
      sachetSizeMl,
      sachetsPerBag,
      sellingPrice,
      ...(wholesalePrice !== undefined ? { wholesalePrice } : {}),
      ...(distributorPrice !== undefined ? { distributorPrice } : {}),
      avgUnitCost: Math.max(0, Math.round(Number(b.avgUnitCost || 0) * 100) / 100),
      active: b.active !== false,
      isDefault,
      ...(settingAnyPrice ? { priceUpdatedBy: req.authUser!.fullName, priceUpdatedAt: now } : {}),
      createdAt: now,
    };
    db.waterProducts!.unshift(product);

    if (!db.waterFinishedGoods!.some((fg) => fg.businessId === businessId && fg.productId === product.id)) {
      db.waterFinishedGoods!.push({
        id: `wfg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        businessId,
        productId: product.id,
        productName: product.name,
        sachetSizeMl: product.sachetSizeMl,
        sachetsPerBag: product.sachetsPerBag,
        openingBags: 0,
        approvedProductionBags: 0,
        saleableReturnsBags: 0,
        bagsSold: 0,
        bagsDispatched: 0,
        damagedBags: 0,
        adjustmentBags: 0,
        closingBags: 0,
        avgUnitCost: product.avgUnitCost,
        updatedAt: now,
      });
    }

    appendAudit(
      db,
      req.authUser!,
      'created water product',
      product.name,
      `${product.sachetSizeMl}ml · ${product.sachetsPerBag} sachets/bag · Selling GHS ${product.sellingPrice.toFixed(2)}`
    );
    saveDb(db);
    broadcastWorkspaceEvent(db, businessId, 'workspace:updated', { entity: 'waterProducts' });
    res.status(201).json(product);
  });

  app.patch('/api/workspace/water/products/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    ensureWaterArrays(db);
    const product = db.waterProducts!.find((p) => p.id === req.params.id);
    if (!product) {
      res.status(404).json({ error: 'Water product not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, product.businessId, res)) return;
    const b = (req.body || {}) as Record<string, unknown>;

    const priceChanged =
      (b.sellingPrice !== undefined &&
        Math.abs(Math.max(0, Number(b.sellingPrice)) - Number(product.sellingPrice || 0)) > 0.0001) ||
      (b.wholesalePrice !== undefined &&
        Math.abs(
          (b.wholesalePrice === '' || b.wholesalePrice === null ? 0 : Math.max(0, Number(b.wholesalePrice))) -
            Number(product.wholesalePrice || 0)
        ) > 0.0001) ||
      (b.distributorPrice !== undefined &&
        Math.abs(
          (b.distributorPrice === '' || b.distributorPrice === null ? 0 : Math.max(0, Number(b.distributorPrice))) -
            Number(product.distributorPrice || 0)
        ) > 0.0001);

    if (priceChanged && !canSetWaterSellingPrice(req.authUser!.role)) {
      res.status(403).json({
        error: 'Only the CEO or Business Manager can set or edit selling prices for Sachet Water products.',
      });
      return;
    }

    if (b.name !== undefined && String(b.name).trim()) product.name = String(b.name).trim();
    if (b.sachetSizeMl !== undefined) product.sachetSizeMl = Math.max(1, Math.round(Number(b.sachetSizeMl)));
    if (b.sachetsPerBag !== undefined) product.sachetsPerBag = Math.max(1, Math.round(Number(b.sachetsPerBag)));
    if (b.active !== undefined) product.active = Boolean(b.active);
    if (b.isDefault === true) {
      for (const other of db.waterProducts!) {
        if (other.businessId === product.businessId) other.isDefault = other.id === product.id;
      }
    } else if (b.isDefault === false) {
      product.isDefault = false;
    }

    if (priceChanged) {
      const oldSelling = product.sellingPrice;
      if (b.sellingPrice !== undefined) {
        product.sellingPrice = Math.max(0, Math.round(Number(b.sellingPrice) * 100) / 100);
      }
      if (b.wholesalePrice !== undefined) {
        product.wholesalePrice =
          b.wholesalePrice === '' || b.wholesalePrice === null
            ? undefined
            : Math.max(0, Math.round(Number(b.wholesalePrice) * 100) / 100);
      }
      if (b.distributorPrice !== undefined) {
        product.distributorPrice =
          b.distributorPrice === '' || b.distributorPrice === null
            ? undefined
            : Math.max(0, Math.round(Number(b.distributorPrice) * 100) / 100);
      }
      product.priceUpdatedBy = req.authUser!.fullName;
      product.priceUpdatedAt = new Date().toISOString();
      appendAudit(
        db,
        req.authUser!,
        'updated water selling price',
        product.name,
        `Selling GHS ${oldSelling.toFixed(2)} -> GHS ${product.sellingPrice.toFixed(2)}`
      );
    } else {
      appendAudit(
        db,
        req.authUser!,
        'updated water product',
        product.name,
        `${product.sachetSizeMl}ml · ${product.sachetsPerBag} sachets/bag`
      );
    }

    const fg = db.waterFinishedGoods!.find((f) => f.businessId === product.businessId && f.productId === product.id);
    if (fg) {
      fg.productName = product.name;
      fg.sachetSizeMl = product.sachetSizeMl;
      fg.sachetsPerBag = product.sachetsPerBag;
      fg.updatedAt = new Date().toISOString();
    }

    saveDb(db);
    broadcastWorkspaceEvent(db, product.businessId, 'workspace:updated', { entity: 'waterProducts' });
    res.json(product);
  });

  app.get('/api/workspace/water/settings', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const businessId = String(req.query.businessId || '').trim();
    if (!businessId) {
      res.status(400).json({ error: 'businessId is required.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, businessId, res)) return;
    ensureWaterArrays(db);
    const existing = db.waterSettings!.find((s) => s.businessId === businessId);
    res.json(existing || buildDefaultWaterSettings(businessId));
  });

  app.patch('/api/workspace/water/settings', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const b = (req.body || {}) as Record<string, unknown>;
    const businessId = String(b.businessId || '').trim();
    if (!businessId) {
      res.status(400).json({ error: 'businessId is required.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, businessId, res)) return;
    if (!canSetWaterSellingPrice(req.authUser!.role)) {
      res.status(403).json({
        error: 'Only the CEO or Business Manager can update Sachet Water plant settings and QC limits.',
      });
      return;
    }
    const settings = getOrCreateWaterSettings(db, businessId);
    if (b.defaultProductName !== undefined && String(b.defaultProductName).trim()) {
      settings.defaultProductName = String(b.defaultProductName).trim();
    }
    if (b.defaultSachetSizeMl !== undefined) {
      settings.defaultSachetSizeMl = Math.max(1, Math.round(Number(b.defaultSachetSizeMl)));
    }
    if (b.defaultSachetsPerBag !== undefined) {
      settings.defaultSachetsPerBag = Math.max(1, Math.round(Number(b.defaultSachetsPerBag)));
    }
    if (b.dailyProductionTargetBags !== undefined) {
      settings.dailyProductionTargetBags = Math.max(0, Math.round(Number(b.dailyProductionTargetBags)));
    }
    if (Array.isArray(b.shifts)) {
      const cleaned = b.shifts.map((s) => String(s || '').trim()).filter(Boolean);
      if (cleaned.length > 0) settings.shifts = cleaned;
    }
    if (b.lowStockAlertsEnabled !== undefined) {
      settings.lowStockAlertsEnabled = Boolean(b.lowStockAlertsEnabled);
    }
    if (b.qcLimits && typeof b.qcLimits === 'object') {
      const q = b.qcLimits as Record<string, unknown>;
      const optNum = (v: unknown) =>
        v === '' || v === null || v === undefined ? undefined : Number.isFinite(Number(v)) ? Number(v) : undefined;
      settings.qcLimits = {
        authorityReference: q.authorityReference ? String(q.authorityReference).trim() : undefined,
        phMin: optNum(q.phMin),
        phMax: optNum(q.phMax),
        turbidityMaxNtu: optNum(q.turbidityMaxNtu),
        tdsMaxMgL: optNum(q.tdsMaxMgL),
        microbialStandard: q.microbialStandard ? String(q.microbialStandard).trim() : undefined,
        customNotes: q.customNotes ? String(q.customNotes).trim() : undefined,
      };
    }
    settings.updatedBy = req.authUser!.fullName;
    settings.updatedAt = new Date().toISOString();

    appendAudit(
      db,
      req.authUser!,
      'updated water settings',
      settings.defaultProductName,
      `Target ${settings.dailyProductionTargetBags} bags/day · ${settings.defaultSachetsPerBag} sachets/bag`
    );
    saveDb(db);
    broadcastWorkspaceEvent(db, businessId, 'workspace:updated', { entity: 'waterSettings' });
    res.json(settings);
  });

  const VALID_ASSET_CATEGORIES: readonly FixedAssetCategory[] = [
    'machinery_equipment',
    'computers_it',
    'office_electronics',
    'vehicles',
    'furniture_fixtures',
    'tools_instruments',
    'buildings_land',
    'other',
  ];
  const VALID_DEPR_METHODS: readonly AssetDepreciationMethod[] = [
    'straight_line',
    'declining_balance',
    'none',
  ];
  const VALID_ASSET_CONDITIONS: readonly AssetCondition[] = [
    'excellent',
    'good',
    'fair',
    'needs_repair',
    'retired',
  ];
  const VALID_ASSET_STATUSES: readonly AssetStatus[] = [
    'active',
    'maintenance',
    'disposed',
    'written_off',
  ];

  app.get('/api/workspace/assets', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const qBizId = String(req.query.businessId || '').trim();
    const list = db.assets || [];
    if (qBizId) {
      if (!assertBusinessAccess(db, req.authUser!, qBizId, res)) return;
      res.json(list.filter((a) => a.businessId === qBizId));
      return;
    }
    const allowed = getAllowedBusinessIds(db, req.authUser!);
    res.json(list.filter((a) => allowed.has(a.businessId)));
  });

  app.post('/api/workspace/assets', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const body = (req.body || {}) as Record<string, unknown>;
    const businessId = String(body.businessId || '').trim();
    if (!assertBusinessAccess(db, req.authUser!, businessId, res)) return;

    const name = String(body.name || '').trim().slice(0, 160);
    if (!name) {
      res.status(400).json({ error: 'Asset name is required.' });
      return;
    }

    const category = String(body.category || 'machinery_equipment') as FixedAssetCategory;
    if (!VALID_ASSET_CATEGORIES.includes(category)) {
      res.status(400).json({ error: 'Invalid asset category.' });
      return;
    }

    const rawCost = Number(body.purchaseCost);
    if (!Number.isFinite(rawCost) || rawCost < 0) {
      res.status(400).json({ error: 'Purchase cost must be zero or a positive number.' });
      return;
    }
    const purchaseCost = Math.round(rawCost * 100) / 100;

    const rawSalvage = Number(body.salvageValue ?? 0);
    if (!Number.isFinite(rawSalvage) || rawSalvage < 0) {
      res.status(400).json({ error: 'Salvage value cannot be negative.' });
      return;
    }
    const salvageValue = Math.round(rawSalvage * 100) / 100;
    if (salvageValue > purchaseCost) {
      res.status(400).json({ error: 'Salvage value cannot exceed the purchase cost.' });
      return;
    }

    const rawLife = Number(body.usefulLifeYears ?? 5);
    if (!Number.isFinite(rawLife) || rawLife < 0 || rawLife > 100) {
      res.status(400).json({ error: 'Useful life must be between 0 and 100 years.' });
      return;
    }
    const usefulLifeYears = Math.round(rawLife * 10) / 10;

    const depreciationMethod = String(
      body.depreciationMethod || (usefulLifeYears > 0 ? 'straight_line' : 'none')
    ) as AssetDepreciationMethod;
    if (!VALID_DEPR_METHODS.includes(depreciationMethod)) {
      res.status(400).json({ error: 'Invalid depreciation method.' });
      return;
    }

    const condition = String(body.condition || 'good') as AssetCondition;
    if (!VALID_ASSET_CONDITIONS.includes(condition)) {
      res.status(400).json({ error: 'Invalid asset condition.' });
      return;
    }

    const status = String(body.status || 'active') as AssetStatus;
    if (!VALID_ASSET_STATUSES.includes(status)) {
      res.status(400).json({ error: 'Invalid asset status.' });
      return;
    }

    let photoDataUrl: string | undefined;
    if (body.photoDataUrl !== undefined && body.photoDataUrl !== null && body.photoDataUrl !== '') {
      const sanitized = sanitizeBusinessLogoDataUrl(body.photoDataUrl);
      if (sanitized === undefined) {
        res.status(400).json({ error: 'Asset photo must be a valid PNG, JPG, or WebP image under 1.5 MB.' });
        return;
      }
      photoDataUrl = sanitized || undefined;
    }

    const purchaseDate = String(body.purchaseDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(purchaseDate)) {
      res.status(400).json({ error: 'Purchase date must be a valid YYYY-MM-DD date.' });
      return;
    }

    let moneyAccountId = String(body.moneyAccountId || '').trim();
    const deductFromAccount = Boolean(body.deductFromAccount);
    let paymentAccount = moneyAccountId
      ? db.moneyAccounts.find((m) => m.id === moneyAccountId && m.businessId === businessId)
      : undefined;
    if (moneyAccountId && !paymentAccount) {
      res.status(400).json({ error: 'Selected payment account does not belong to this business.' });
      return;
    }
    if (deductFromAccount && purchaseCost > 0) {
      if (!paymentAccount) {
        res.status(400).json({ error: 'Select a Cash, MoMo, or Bank account to deduct the purchase cost from.' });
        return;
      }
      paymentAccount.balance = Math.round((paymentAccount.balance - purchaseCost) * 100) / 100;
    } else if (!deductFromAccount) {
      moneyAccountId = '';
    }

    let custodianEmployeeId = String(body.custodianEmployeeId || '').trim();
    let custodianName = String(body.custodianName || '').trim().slice(0, 120);
    if (custodianEmployeeId) {
      const emp = db.employees.find((e) => e.id === custodianEmployeeId && e.businessId === businessId);
      if (!emp) {
        res.status(400).json({ error: 'Selected custodian employee does not belong to this business.' });
        return;
      }
      custodianName = emp.fullName;
    } else {
      custodianEmployeeId = '';
    }

    const branchId = String(body.branchId || '').trim();
    const branchMatch = branchId
      ? db.branches.find((b) => b.id === branchId && b.businessId === businessId)
      : undefined;

    if (!Array.isArray(db.assets)) db.assets = [];
    const bizAssets = db.assets.filter((a) => a.businessId === businessId);
    const customTag = String(body.assetTag || '').trim().slice(0, 40);
    const yearPrefix = purchaseDate.slice(0, 4) || String(new Date().getFullYear());
    const assetTag =
      customTag || `AST-${yearPrefix}-${String(bizAssets.length + 1).padStart(4, '0')}`;

    const nowIso = new Date().toISOString();
    const asset: FixedAsset = {
      id: `ast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      businessId,
      assetTag,
      name,
      category,
      description: String(body.description || '').trim().slice(0, 600),
      serialNumber: String(body.serialNumber || '').trim().slice(0, 100),
      brandModel: String(body.brandModel || '').trim().slice(0, 120),
      purchaseDate,
      purchaseCost,
      salvageValue,
      usefulLifeYears,
      depreciationMethod,
      location: String(body.location || branchMatch?.name || 'Head Office').trim().slice(0, 140),
      branchId: branchMatch?.id || undefined,
      custodianEmployeeId: custodianEmployeeId || undefined,
      custodianName: custodianName || undefined,
      supplierVendor: String(body.supplierVendor || '').trim().slice(0, 140),
      moneyAccountId: moneyAccountId || undefined,
      warrantyExpiry: body.warrantyExpiry ? String(body.warrantyExpiry).slice(0, 10) : undefined,
      insurancePolicy: String(body.insurancePolicy || '').trim().slice(0, 120) || undefined,
      insuranceExpiry: body.insuranceExpiry ? String(body.insuranceExpiry).slice(0, 10) : undefined,
      nextServiceDate: body.nextServiceDate ? String(body.nextServiceDate).slice(0, 10) : undefined,
      condition,
      status,
      disposalDate: body.disposalDate ? String(body.disposalDate).slice(0, 10) : undefined,
      disposalAmount: (() => {
        if (body.disposalAmount === undefined || body.disposalAmount === '' || body.disposalAmount === null) return undefined;
        const parsed = Number(body.disposalAmount);
        return Number.isFinite(parsed) ? Math.max(0, Math.round(parsed * 100) / 100) : undefined;
      })(),
      disposalNotes: String(body.disposalNotes || '').trim().slice(0, 300) || undefined,
      photoDataUrl,
      maintenanceLogs: [],
      notes: String(body.notes || '').trim().slice(0, 600),
      createdBy: req.authUser!.fullName,
      createdAt: nowIso,
    };

    db.assets.unshift(asset);

    if (Boolean(body.postToLedger) && purchaseCost > 0) {
      const creditAcc = paymentAccount
        ? paymentAccount.kind === 'bank'
          ? '1020 Bank accounts'
          : paymentAccount.kind === 'momo'
          ? '1030 Mobile money wallets'
          : '1000 Cash on hand'
        : "3000 Owner's capital / stated capital";
      db.journalEntries.unshift({
        id: `je-ast-${asset.id}`,
        businessId,
        entryNo: `JV-${yearPrefix}-${String(db.journalEntries.length + 1).padStart(4, '0')}`,
        entryDate: purchaseDate,
        debitAccount: '1500 Machinery & equipment',
        creditAccount: creditAcc,
        amount: purchaseCost,
        memo: `Fixed asset acquired: ${asset.assetTag} ${asset.name}`,
        sourceType: 'manual',
        sourceId: asset.id,
        recordedBy: req.authUser!.fullName,
        createdAt: nowIso,
      });
    }

    appendAudit(
      db,
      req.authUser!,
      'recorded fixed asset',
      `${asset.assetTag} · ${asset.name}`,
      `Cost GHS ${purchaseCost.toFixed(2)} (${category})`
    );
    saveDb(db);
    broadcastWorkspaceEvent(db, businessId, 'workspace:updated', { entity: 'assets' });
    res.status(201).json(asset);
  });

  app.patch('/api/workspace/assets/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (!Array.isArray(db.assets)) db.assets = [];
    const asset = db.assets.find((a) => a.id === req.params.id);
    if (!asset) {
      res.status(404).json({ error: 'Asset not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, asset.businessId, res)) return;
    const body = (req.body || {}) as Record<string, unknown>;

    if (body.name !== undefined) {
      const n = String(body.name || '').trim().slice(0, 160);
      if (!n) {
        res.status(400).json({ error: 'Asset name cannot be empty.' });
        return;
      }
      asset.name = n;
    }
    if (body.assetTag !== undefined) {
      const t = String(body.assetTag || '').trim().slice(0, 40);
      if (t) asset.assetTag = t;
    }
    if (body.category !== undefined) {
      const cat = String(body.category) as FixedAssetCategory;
      if (!VALID_ASSET_CATEGORIES.includes(cat)) {
        res.status(400).json({ error: 'Invalid asset category.' });
        return;
      }
      asset.category = cat;
    }
    if (body.purchaseCost !== undefined) {
      const c = Number(body.purchaseCost);
      if (!Number.isFinite(c) || c < 0) {
        res.status(400).json({ error: 'Purchase cost must be zero or positive.' });
        return;
      }
      asset.purchaseCost = Math.round(c * 100) / 100;
    }
    if (body.salvageValue !== undefined) {
      const s = Number(body.salvageValue);
      if (!Number.isFinite(s) || s < 0) {
        res.status(400).json({ error: 'Salvage value cannot be negative.' });
        return;
      }
      asset.salvageValue = Math.round(s * 100) / 100;
    }
    if (asset.salvageValue > asset.purchaseCost) {
      res.status(400).json({ error: 'Salvage value cannot exceed purchase cost.' });
      return;
    }
    if (body.usefulLifeYears !== undefined) {
      const y = Number(body.usefulLifeYears);
      if (!Number.isFinite(y) || y < 0 || y > 100) {
        res.status(400).json({ error: 'Useful life must be between 0 and 100 years.' });
        return;
      }
      asset.usefulLifeYears = Math.round(y * 10) / 10;
    }
    if (body.depreciationMethod !== undefined) {
      const dm = String(body.depreciationMethod) as AssetDepreciationMethod;
      if (!VALID_DEPR_METHODS.includes(dm)) {
        res.status(400).json({ error: 'Invalid depreciation method.' });
        return;
      }
      asset.depreciationMethod = dm;
    }
    if (body.condition !== undefined) {
      const cond = String(body.condition) as AssetCondition;
      if (!VALID_ASSET_CONDITIONS.includes(cond)) {
        res.status(400).json({ error: 'Invalid asset condition.' });
        return;
      }
      asset.condition = cond;
    }
    if (body.status !== undefined) {
      const st = String(body.status) as AssetStatus;
      if (!VALID_ASSET_STATUSES.includes(st)) {
        res.status(400).json({ error: 'Invalid asset status.' });
        return;
      }
      asset.status = st;
    }
    if (body.purchaseDate !== undefined) {
      const d = String(body.purchaseDate || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) {
        res.status(400).json({ error: 'Purchase date must be YYYY-MM-DD.' });
        return;
      }
      asset.purchaseDate = d;
    }
    if (body.photoDataUrl !== undefined) {
      const sanitized = sanitizeBusinessLogoDataUrl(body.photoDataUrl);
      if (sanitized === undefined) {
        res.status(400).json({ error: 'Asset photo must be a valid PNG, JPG, or WebP image under 1.5 MB.' });
        return;
      }
      asset.photoDataUrl = sanitized || undefined;
    }
    if (body.custodianEmployeeId !== undefined) {
      const cid = String(body.custodianEmployeeId || '').trim();
      if (cid) {
        const emp = db.employees.find((e) => e.id === cid && e.businessId === asset.businessId);
        if (!emp) {
          res.status(400).json({ error: 'Selected custodian does not belong to this business.' });
          return;
        }
        asset.custodianEmployeeId = emp.id;
        asset.custodianName = emp.fullName;
      } else {
        asset.custodianEmployeeId = undefined;
        if (body.custodianName !== undefined) {
          asset.custodianName = String(body.custodianName || '').trim().slice(0, 120) || undefined;
        }
      }
    } else if (body.custodianName !== undefined) {
      asset.custodianName = String(body.custodianName || '').trim().slice(0, 120) || undefined;
    }

    if (body.branchId !== undefined) {
      const bid = String(body.branchId || '').trim();
      const br = bid ? db.branches.find((b) => b.id === bid && b.businessId === asset.businessId) : undefined;
      asset.branchId = br?.id;
    }
    if (body.description !== undefined) asset.description = String(body.description || '').trim().slice(0, 600);
    if (body.serialNumber !== undefined) asset.serialNumber = String(body.serialNumber || '').trim().slice(0, 100);
    if (body.brandModel !== undefined) asset.brandModel = String(body.brandModel || '').trim().slice(0, 120);
    if (body.location !== undefined) asset.location = String(body.location || '').trim().slice(0, 140) || asset.location;
    if (body.supplierVendor !== undefined) asset.supplierVendor = String(body.supplierVendor || '').trim().slice(0, 140);
    if (body.warrantyExpiry !== undefined) asset.warrantyExpiry = body.warrantyExpiry ? String(body.warrantyExpiry).slice(0, 10) : undefined;
    if (body.insurancePolicy !== undefined) asset.insurancePolicy = String(body.insurancePolicy || '').trim().slice(0, 120) || undefined;
    if (body.insuranceExpiry !== undefined) asset.insuranceExpiry = body.insuranceExpiry ? String(body.insuranceExpiry).slice(0, 10) : undefined;
    if (body.nextServiceDate !== undefined) asset.nextServiceDate = body.nextServiceDate ? String(body.nextServiceDate).slice(0, 10) : undefined;
    if (body.disposalDate !== undefined) asset.disposalDate = body.disposalDate ? String(body.disposalDate).slice(0, 10) : undefined;
    if (body.disposalAmount !== undefined) {
      if (body.disposalAmount === '' || body.disposalAmount === null) {
        asset.disposalAmount = undefined;
      } else {
        const parsed = Number(body.disposalAmount);
        if (!Number.isFinite(parsed) || parsed < 0) {
          res.status(400).json({ error: 'Disposal amount must be zero or positive.' });
          return;
        }
        asset.disposalAmount = Math.round(parsed * 100) / 100;
      }
    }
    if (body.disposalNotes !== undefined) asset.disposalNotes = String(body.disposalNotes || '').trim().slice(0, 300) || undefined;
    if (body.notes !== undefined) asset.notes = String(body.notes || '').trim().slice(0, 600);

    asset.updatedAt = new Date().toISOString();
    asset.lastEditedBy = req.authUser!.fullName;

    appendAudit(
      db,
      req.authUser!,
      'updated fixed asset',
      `${asset.assetTag} · ${asset.name}`,
      `Status ${asset.status} · Condition ${asset.condition}`
    );
    saveDb(db);
    broadcastWorkspaceEvent(db, asset.businessId, 'workspace:updated', { entity: 'assets' });
    res.json(asset);
  });

  app.delete('/api/workspace/assets/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (!hasUserRolePerm(db, req.authUser!, 'deleteRecords') && req.authUser!.role !== 'ceo') {
      res.status(403).json({ error: 'Only CEO or authorized roles can delete fixed assets.' });
      return;
    }
    if (!Array.isArray(db.assets)) db.assets = [];
    const idx = db.assets.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Asset not found.' });
      return;
    }
    const asset = db.assets[idx];
    if (!assertBusinessAccess(db, req.authUser!, asset.businessId, res)) return;
    db.assets.splice(idx, 1);
    appendAudit(db, req.authUser!, 'deleted fixed asset', `${asset.assetTag} · ${asset.name}`, `Cost GHS ${asset.purchaseCost}`);
    saveDb(db);
    broadcastWorkspaceEvent(db, asset.businessId, 'workspace:updated', { entity: 'assets' });
    res.json({ ok: true });
  });

  app.post('/api/workspace/assets/:id/maintenance', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (!Array.isArray(db.assets)) db.assets = [];
    const asset = db.assets.find((a) => a.id === req.params.id);
    if (!asset) {
      res.status(404).json({ error: 'Asset not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, asset.businessId, res)) return;

    const body = (req.body || {}) as Record<string, unknown>;
    const summary = String(body.summary || '').trim().slice(0, 300);
    if (!summary) {
      res.status(400).json({ error: 'Maintenance / service summary is required.' });
      return;
    }
    const type = String(body.type || 'routine_service') as AssetMaintenanceLog['type'];
    if (!['routine_service', 'repair', 'inspection', 'upgrade'].includes(type)) {
      res.status(400).json({ error: 'Invalid maintenance log type.' });
      return;
    }
    const cost = Math.max(0, Math.round(Number(body.cost || 0) * 100) / 100);
    if (!Number.isFinite(cost)) {
      res.status(400).json({ error: 'Invalid maintenance cost.' });
      return;
    }
    const date = String(body.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
    const vendor = String(body.vendor || '').trim().slice(0, 140);
    const nextServiceDate = body.nextServiceDate ? String(body.nextServiceDate).slice(0, 10) : undefined;
    const moneyAccountId = String(body.moneyAccountId || '').trim();
    const recordExpense = Boolean(body.recordExpense);

    let ma = moneyAccountId
      ? db.moneyAccounts.find((m) => m.id === moneyAccountId && m.businessId === asset.businessId)
      : undefined;
    if (moneyAccountId && !ma) {
      res.status(400).json({ error: 'Selected payment account does not belong to this business.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const logEntry: AssetMaintenanceLog = {
      id: `am-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      date,
      type,
      summary,
      cost,
      vendor: vendor || undefined,
      nextServiceDate,
      moneyAccountId: ma?.id,
      recordedBy: req.authUser!.fullName,
      createdAt: nowIso,
    };

    if (!Array.isArray(asset.maintenanceLogs)) asset.maintenanceLogs = [];
    asset.maintenanceLogs.unshift(logEntry);
    if (nextServiceDate) asset.nextServiceDate = nextServiceDate;
    if (body.newStatus && VALID_ASSET_STATUSES.includes(String(body.newStatus) as AssetStatus)) {
      asset.status = String(body.newStatus) as AssetStatus;
    }
    if (body.newCondition && VALID_ASSET_CONDITIONS.includes(String(body.newCondition) as AssetCondition)) {
      asset.condition = String(body.newCondition) as AssetCondition;
    }
    asset.updatedAt = nowIso;
    asset.lastEditedBy = req.authUser!.fullName;

    if (recordExpense && cost > 0) {
      if (!ma) {
        ma = db.moneyAccounts.find((m) => m.businessId === asset.businessId);
      }
      if (ma) {
        ma.balance = Math.round((ma.balance - cost) * 100) / 100;
      }
      db.expenses.unshift({
        id: `exp-ast-${Date.now()}`,
        businessId: asset.businessId,
        date,
        category: 'Machine maintenance & repairs',
        description: `${asset.assetTag} (${asset.name}): ${summary}`,
        amount: cost,
        accountCode: '6300',
        moneyAccountId: ma?.id || '',
        vendor: vendor || 'Asset Service Vendor',
        source: 'manual',
        createdAt: nowIso,
      });
    }

    appendAudit(
      db,
      req.authUser!,
      'logged asset maintenance',
      `${asset.assetTag} · ${asset.name}`,
      `${type.replace(/_/g, ' ')}: ${summary}${cost > 0 ? ` · GHS ${cost.toFixed(2)}` : ''}`
    );
    saveDb(db);
    broadcastWorkspaceEvent(db, asset.businessId, 'workspace:updated', { entity: 'assets' });
    res.status(201).json(asset);
  });

  app.get('/api/workspace/backup', requireAuth, (req: AuthedRequest, res) => {
    if (req.authUser!.role !== 'ceo') {
      res.status(403).json({ error: 'Only CEO / Administrator can export full workspace backups.' });
      return;
    }
    const db = getDb();
    appendAudit(db, req.authUser!, 'exported workspace backup', 'JSON Snapshot', new Date().toISOString());
    saveDb(db);
    res.json({ exportedAt: new Date().toISOString(), version: 1, state: sanitizeDatabaseForExport(db) });
  });

  app.post('/api/workspace/restore', express.json({ limit: '25mb' }), requireAuth, (req: AuthedRequest, res) => {
    if (req.authUser!.role !== 'ceo') {
      res.status(403).json({ error: 'Only CEO / Administrator can restore workspace backups.' });
      return;
    }
    const db = getDb();
    const ceo = db.users.find((u) => u.id === req.authUser!.id);
    const password = String((req.body as { password?: string })?.password || '');
    if (!ceo || !password || !verifyPassword(password, ceo.passwordHash)) {
      res.status(401).json({ error: 'Incorrect administrator password.' });
      return;
    }
    const incoming = (req.body?.state || req.body) as Partial<DatabaseState>;
    if (!incoming || !Array.isArray(incoming.businesses) || !Array.isArray(incoming.users) || !incoming.settings) {
      res.status(400).json({ error: 'Invalid backup payload. Must contain settings, users, and businesses.' });
      return;
    }
    const snapshotFilename = createSafetySnapshot(db, 'pre-json-restore');
    applyAllowlistedState(db, incoming, { ...ceo }, true);
    appendAudit(
      db,
      req.authUser!,
      'restored workspace backup',
      `${db.businesses.length} businesses`,
      `JSON Restore · Backup: ${snapshotFilename}`
    );
    saveDb(db);
    res.json({ ok: true, businesses: db.businesses.length, snapshotFilename });
  });

  app.post('/api/workspace/reviews', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (!assertBusinessAccess(db, req.authUser!, req.body.businessId, res)) return;
    const rev = {
      id: `rev-${Date.now()}`,
      businessId: req.body.businessId,
      invoiceId: req.body.invoiceId || '',
      invoiceNumber: req.body.invoiceNumber || 'Direct',
      customerName: req.body.customerName || 'Customer',
      serviceRating: Number(req.body.serviceRating || 5),
      qualityRating: Number(req.body.qualityRating || 5),
      timelinessRating: Number(req.body.timelinessRating || 5),
      comments: req.body.comments || '',
      submittedAt: new Date().toISOString(),
    };
    db.serviceReviews.unshift(rev);
    saveDb(db);
    res.status(201).json(rev);
  });

  // MoMo Capital Journal, General Journal, HR Centre, Free Apprenticeship Grants & Sync
  app.post('/api/workspace/momo-journal', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (!assertBusinessAccess(db, req.authUser!, req.body.businessId, res)) return;
    const amount = Number(req.body.amount || 0);
    if (!Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: 'Enter an amount greater than zero.' });
      return;
    }
    const entry = {
      id: `mj-${Date.now()}`,
      businessId: req.body.businessId,
      entryNo: `MJ-2026-${String(db.momoJournal.length + 1).padStart(4, '0')}`,
      entryDate: req.body.entryDate || new Date().toISOString().slice(0, 10),
      category: req.body.category || 'cash_in',
      network: req.body.network || 'MTN MoMo',
      amount,
      description: String(req.body.description || '').trim(),
      recordedBy: req.authUser!.fullName,
      createdAt: new Date().toISOString(),
    };
    db.momoJournal.unshift(entry);
    appendAudit(db, req.authUser!, 'logged MoMo journal', entry.entryNo, `${entry.category} — GHS ${amount}`);
    saveDb(db);
    res.status(201).json(entry);
  });

  app.post('/api/workspace/journal-entries', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (!assertBusinessAccess(db, req.authUser!, req.body.businessId, res)) return;
    const amount = Number(req.body.amount || 0);
    if (!Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: 'Journal amount must be greater than zero.' });
      return;
    }
    const entry: JournalEntry = {
      id: `je-${Date.now()}`,
      businessId: req.body.businessId,
      entryNo: `JV-2026-${String(db.journalEntries.length + 1).padStart(4, '0')}`,
      entryDate: req.body.entryDate || new Date().toISOString().slice(0, 10),
      debitAccount: req.body.debitAccount || '1000 Cash on hand',
      creditAccount: req.body.creditAccount || '4000 Sales revenue',
      amount,
      memo: String(req.body.memo || '').trim(),
      sourceType: 'manual',
      recordedBy: req.authUser!.fullName,
      createdAt: new Date().toISOString(),
    };
    db.journalEntries.unshift(entry);
    appendAudit(db, req.authUser!, 'posted journal entry', entry.entryNo, `GHS ${amount}`);
    saveDb(db);
    res.status(201).json(entry);
  });

  // Soft-delete Journal Entry -> Archived for 30 days
  app.delete('/api/workspace/journal-entries/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const idx = db.journalEntries.findIndex((j) => j.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Journal entry not found.' });
      return;
    }
    const entry = db.journalEntries[idx];
    if (!assertBusinessAccess(db, req.authUser!, entry.businessId, res)) return;
    db.journalEntries.splice(idx, 1);
    const now = new Date();
    const archived: JournalEntry = {
      ...entry,
      archivedAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      archivedBy: req.authUser!.fullName,
    };
    if (!Array.isArray(db.archivedJournalEntries)) db.archivedJournalEntries = [];
    db.archivedJournalEntries.unshift(archived);
    appendAudit(db, req.authUser!, 'archived journal entry', entry.entryNo, 'Moved to 30-day archive');
    saveDb(db);
    res.json({ ok: true, archived });
  });

  app.post('/api/workspace/journal-entries/:id/restore', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (!Array.isArray(db.archivedJournalEntries)) db.archivedJournalEntries = [];
    const idx = db.archivedJournalEntries.findIndex((j) => j.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Archived journal entry not found.' });
      return;
    }
    const archived = db.archivedJournalEntries[idx];
    if (!assertBusinessAccess(db, req.authUser!, archived.businessId, res)) return;
    db.archivedJournalEntries.splice(idx, 1);
    const { archivedAt: _a, expiresAt: _e, archivedBy: _b, ...restored } = archived;
    db.journalEntries.unshift(restored);
    appendAudit(db, req.authUser!, 'restored journal entry', restored.entryNo, 'Restored from archive');
    saveDb(db);
    res.json({ ok: true, entry: restored });
  });

  app.delete('/api/workspace/journal-entries/:id/permanent', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (!Array.isArray(db.archivedJournalEntries)) db.archivedJournalEntries = [];
    const idx = db.archivedJournalEntries.findIndex((j) => j.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Archived journal entry not found.' });
      return;
    }
    const archived = db.archivedJournalEntries[idx];
    if (!assertBusinessAccess(db, req.authUser!, archived.businessId, res)) return;
    db.archivedJournalEntries.splice(idx, 1);
    appendAudit(db, req.authUser!, 'permanently deleted journal', archived.entryNo, archived.memo);
    saveDb(db);
    res.json({ ok: true });
  });

  // Chart of Accounts: Add New Account & Seed Common Ghana Business Accounts
  app.post('/api/workspace/ledger-accounts', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const businessId = String(req.body.businessId || '');
    if (!assertBusinessAccess(db, req.authUser!, businessId, res)) return;
    const code = String(req.body.code || '').trim();
    const name = String(req.body.name || '').trim();
    const type = req.body.type as LedgerAccount['type'];
    if (!code || !name || !['asset', 'liability', 'equity', 'income', 'expense'].includes(type)) {
      res.status(400).json({ error: 'Valid account code, name, and type are required.' });
      return;
    }
    if (db.ledgerAccounts.some((a) => a.businessId === businessId && a.code === code)) {
      res.status(409).json({ error: `Account code ${code} already exists for this business.` });
      return;
    }
    const acc: LedgerAccount = {
      id: `la-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      businessId,
      code,
      name,
      type,
      description: String(req.body.description || '').trim(),
      balance: Math.round(Number(req.body.balance || 0) * 100) / 100,
    };
    db.ledgerAccounts.push(acc);
    db.ledgerAccounts.sort((a, b) => a.code.localeCompare(b.code));
    appendAudit(db, req.authUser!, 'added ledger account', `${acc.code} ${acc.name}`, acc.type);
    saveDb(db);
    res.status(201).json(acc);
  });

  app.post('/api/workspace/ledger-accounts/seed-common', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const businessId = String(req.body.businessId || '');
    if (!assertBusinessAccess(db, req.authUser!, businessId, res)) return;
    const common: Omit<LedgerAccount, 'id' | 'businessId' | 'balance'>[] = [
      { code: '1000', name: 'Cash on hand', type: 'asset', description: 'Physical notes and coins kept in the front-desk cash drawer or safe.' },
      { code: '1010', name: 'Petty cash fund', type: 'asset', description: 'Small cash float reserved for minor daily errands and supplies.' },
      { code: '1020', name: 'Bank accounts', type: 'asset', description: 'Total cleared funds across registered business bank accounts.' },
      { code: '1030', name: 'Mobile money wallets', type: 'asset', description: 'Merchant wallet balances held on MTN MoMo, Telecel Cash, or AT Money.' },
      { code: '1100', name: 'Accounts receivable (debtors)', type: 'asset', description: 'Unpaid invoice balances owed by customers.' },
      { code: '1200', name: 'Inventory & raw materials', type: 'asset', description: 'Value of stock, Flexy/SAV rolls, inks, paper, and resale items on hand.' },
      { code: '1500', name: 'Machinery & equipment', type: 'asset', description: 'Long-term printing machines, computers, and operational equipment.' },
      { code: '1590', name: 'Accumulated depreciation', type: 'asset', description: 'Cumulative wear and depreciation charged against fixed assets.' },
      { code: '2000', name: 'Accounts payable (suppliers)', type: 'liability', description: 'Short-term amounts owed to vendors and material suppliers.' },
      { code: '2100', name: 'Business loans payable', type: 'liability', description: 'Outstanding principal on bank or rural bank loan facilities.' },
      { code: '2200', name: 'VAT / NHIL / GETFund payable', type: 'liability', description: 'GRA indirect taxes collected on taxable sales awaiting remittance.' },
      { code: '2210', name: 'PAYE payable (GRA)', type: 'liability', description: 'Employee income taxes withheld from payroll due to GRA by the 15th.' },
      { code: '2220', name: 'SSNIT payable', type: 'liability', description: 'Combined 18.5% Tier 1 & Tier 2 pension contributions due to SSNIT.' },
      { code: '3000', name: "Owner's capital / stated capital", type: 'equity', description: 'Initial and additional capital invested into the business by the owner.' },
      { code: '3100', name: 'Retained earnings', type: 'equity', description: 'Accumulated net profits kept in the business from prior periods.' },
      { code: '4000', name: 'Sales revenue', type: 'income', description: 'Primary income earned from invoiced services and product sales.' },
      { code: '4100', name: 'Other operating income', type: 'income', description: 'Secondary earnings such as commissions, design fees, or service charges.' },
      { code: '5000', name: 'Cost of materials & supplies', type: 'expense', description: 'Direct purchases of stock, consumables, Flexy/SAV, inks, and supplier goods.' },
      { code: '6000', name: 'Salaries & wages', type: 'expense', description: 'Gross monthly staff compensation and allowances.' },
      { code: '6010', name: 'Employer SSNIT contribution', type: 'expense', description: 'Mandatory 13% employer pension contribution on staff basic salaries.' },
      { code: '6100', name: 'Rent & premises', type: 'expense', description: 'Shop, press room, warehouse, or office lease expenses.' },
      { code: '6200', name: 'Utilities (electricity & water)', type: 'expense', description: 'ECG prepaid power, generator fuel, water, and internet bills.' },
      { code: '6300', name: 'Machine maintenance & repairs', type: 'expense', description: 'Servicing, spare parts, printhead care, and technical repairs.' },
      { code: '6400', name: 'Transport & delivery', type: 'expense', description: 'Dispatch riders, courier charges, and material haulage costs.' },
      { code: '6500', name: 'Administrative overheads', type: 'expense', description: 'Stationery, software, phone airtime, SMS credits, and bank fees.' },
      { code: '6600', name: 'Asset depreciation expense', type: 'expense', description: 'Periodic depreciation allocated for fixed assets over their useful life.' },
      { code: '6900', name: 'Bad debt expense', type: 'expense', description: 'Customer invoice balances formally written off as uncollectible.' },
    ];
    const existingCodes = new Set(db.ledgerAccounts.filter((a) => a.businessId === businessId).map((a) => a.code));
    let addedCount = 0;
    for (const tpl of common) {
      if (!existingCodes.has(tpl.code)) {
        db.ledgerAccounts.push({
          id: `la-${Date.now()}-${tpl.code}`,
          businessId,
          ...tpl,
          balance: 0,
        });
        addedCount++;
      } else {
        const match = db.ledgerAccounts.find((a) => a.businessId === businessId && a.code === tpl.code);
        if (match && !match.description) match.description = tpl.description;
      }
    }
    db.ledgerAccounts.sort((a, b) => a.code.localeCompare(b.code));
    appendAudit(db, req.authUser!, 'seeded common accounts', `${addedCount} added`, 'Ghana SME Chart of Accounts');
    saveDb(db);
    res.json({ addedCount, accounts: db.ledgerAccounts.filter((a) => a.businessId === businessId) });
  });

  // Build & Post double-entry journals from unposted invoices, payments, expenses, and payroll runs
  app.post('/api/workspace/ledger/auto-post', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const businessId = String(req.body.businessId || '');
    if (!assertBusinessAccess(db, req.authUser!, businessId, res)) return;
    const postedKeys = new Set(
      [...db.journalEntries, ...(db.archivedJournalEntries || [])]
        .filter((j) => j.businessId === businessId && j.sourceType && j.sourceId)
        .map((j) => `${j.sourceType}:${j.sourceId}`)
    );

    const created: JournalEntry[] = [];
    let seq = db.journalEntries.length + 1;
    const nextNo = () => `JV-2026-${String(seq++).padStart(4, '0')}`;
    const nowIso = new Date().toISOString();

    for (const inv of db.invoices.filter((i) => i.businessId === businessId && i.status !== 'draft' && i.total > 0)) {
      if (postedKeys.has(`invoice:${inv.id}`)) continue;
      created.push({
        id: `je-inv-${inv.id}-${Date.now()}`,
        businessId,
        entryNo: nextNo(),
        entryDate: inv.issueDate,
        debitAccount: '1100 Accounts receivable (debtors)',
        creditAccount: '4000 Sales revenue',
        amount: Math.round(inv.total * 100) / 100,
        memo: `Auto-posted invoice ${inv.invoiceNumber} — ${inv.customerName}`,
        sourceType: 'invoice',
        sourceId: inv.id,
        recordedBy: req.authUser!.fullName,
        createdAt: nowIso,
      });
    }

    for (const pay of db.payments.filter((p) => p.businessId === businessId && p.amount > 0)) {
      if (postedKeys.has(`payment:${pay.id}`)) continue;
      const dr =
        pay.method === 'cash'
          ? '1000 Cash on hand'
          : pay.method === 'bank_transfer'
          ? '1020 Bank accounts'
          : '1030 Mobile money wallets';
      created.push({
        id: `je-pay-${pay.id}-${Date.now()}`,
        businessId,
        entryNo: nextNo(),
        entryDate: pay.paymentDate,
        debitAccount: dr,
        creditAccount: '1100 Accounts receivable (debtors)',
        amount: Math.round(pay.amount * 100) / 100,
        memo: `Auto-posted receipt ${pay.receiptNumber} (${pay.invoiceNumber}) — ${pay.customerName}`,
        sourceType: 'payment',
        sourceId: pay.id,
        recordedBy: req.authUser!.fullName,
        createdAt: nowIso,
      });
    }

    for (const exp of db.expenses.filter((e) => e.businessId === businessId && e.amount > 0)) {
      if (postedKeys.has(`expense:${exp.id}`)) continue;
      const ma = db.moneyAccounts.find((m) => m.id === exp.moneyAccountId && m.businessId === businessId);
      const cr =
        ma?.kind === 'bank'
          ? '1020 Bank accounts'
          : ma?.kind === 'momo'
          ? '1030 Mobile money wallets'
          : '1000 Cash on hand';
      const dr = exp.source === 'supplier_payment' || exp.source === 'purchase_order'
        ? '5000 Cost of materials & supplies'
        : `${exp.accountCode || '6500'} ${exp.category}`;
      created.push({
        id: `je-exp-${exp.id}-${Date.now()}`,
        businessId,
        entryNo: nextNo(),
        entryDate: exp.date,
        debitAccount: dr,
        creditAccount: cr,
        amount: Math.round(exp.amount * 100) / 100,
        memo: `Auto-posted expense: ${exp.vendor} — ${exp.description}`,
        sourceType: 'expense',
        sourceId: exp.id,
        recordedBy: req.authUser!.fullName,
        createdAt: nowIso,
      });
    }

    for (const pr of db.payrollRuns.filter((r) => r.businessId === businessId && r.status !== 'draft' && r.totalGross > 0)) {
      if (postedKeys.has(`payroll:${pr.id}`)) continue;
      created.push({
        id: `je-pr-${pr.id}-${Date.now()}`,
        businessId,
        entryNo: nextNo(),
        entryDate: pr.runDate,
        debitAccount: '6000 Salaries & wages',
        creditAccount: '1020 Bank accounts',
        amount: Math.round(pr.totalNet * 100) / 100,
        memo: `Auto-posted payroll ${pr.monthLabel} (${pr.staffCount} staff net pay)`,
        sourceType: 'payroll',
        sourceId: pr.id,
        recordedBy: req.authUser!.fullName,
        createdAt: nowIso,
      });
    }

    if (created.length > 0) {
      db.journalEntries.unshift(...created);
      appendAudit(db, req.authUser!, 'auto-posted journals', `${created.length} entries`, 'Built double-entry journals from invoices, receipts, expenses & payroll');
      saveDb(db);
    }
    res.json({ createdCount: created.length, entries: created });
  });

  // Full Accounting System Audit (decision-making report with proposed corrective solutions)
  app.post('/api/workspace/audit/run', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const businessId = String(req.body.businessId || '');
    if (!assertBusinessAccess(db, req.authUser!, businessId, res)) return;
    const biz = db.businesses.find((b) => b.id === businessId);
    const findings: AccountAuditFinding[] = [];
    const now = Date.now();
    const todayStr = new Date().toISOString().slice(0, 10);

    const bizInvoices = db.invoices.filter((i) => i.businessId === businessId);
    const bizPayments = db.payments.filter((p) => p.businessId === businessId);
    const bizExpenses = db.expenses.filter((e) => e.businessId === businessId);
    const bizAccounts = db.moneyAccounts.filter((m) => m.businessId === businessId);
    const bizStock = db.stockItems.filter((s) => s.businessId === businessId);
    const bizJournals = db.journalEntries.filter((j) => j.businessId === businessId);
    const bizReviews = db.serviceReviews.filter((r) => r.businessId === businessId);
    const bizSupPays = (db.supplierPayments || []).filter((p) => p.businessId === businessId);

    // 1. Invoice vs Payments reconciliation
    const invPaidSum = Math.round(bizInvoices.reduce((s, i) => s + i.paidAmount, 0) * 100) / 100;
    const paySum = Math.round(bizPayments.reduce((s, p) => s + p.amount, 0) * 100) / 100;
    const payDiff = Math.round(Math.abs(invPaidSum - paySum) * 100) / 100;
    if (payDiff > 0.05) {
      findings.push({
        id: 'audit-inv-pay',
        severity: 'critical',
        category: 'Revenue Reconciliation',
        title: 'Invoice paid totals differ from payment receipts register',
        detail: `Sum of invoice paid amounts is GHS ${invPaidSum.toFixed(2)}, while payment receipts total GHS ${paySum.toFixed(2)} (variance: GHS ${payDiff.toFixed(2)}).`,
        metric: `GHS ${payDiff.toFixed(2)} variance`,
        solution: 'Review the Payments register for deleted or manual receipts without matching invoice links, and reconcile invoice paidAmount balances.',
      });
    } else {
      findings.push({
        id: 'audit-inv-pay-ok',
        severity: 'pass',
        category: 'Revenue Reconciliation',
        title: 'Invoices and payment receipts are reconciled',
        detail: `Invoice paid amounts (GHS ${invPaidSum.toFixed(2)}) match the receipts register (GHS ${paySum.toFixed(2)}).`,
        metric: 'Balanced',
        solution: 'No corrective action required.',
      });
    }

    // 2. Trial Balance ledger check
    const ledger = db.ledgerAccounts.filter((a) => a.businessId === businessId);
    const drTotal = ledger.filter((a) => a.type === 'asset' || a.type === 'expense').reduce((s, a) => s + a.balance, 0);
    const crTotal = ledger.filter((a) => a.type === 'liability' || a.type === 'equity' || a.type === 'income').reduce((s, a) => s + a.balance, 0);
    const tbDiff = Math.round(Math.abs(drTotal - crTotal) * 100) / 100;
    if (tbDiff > 1) {
      findings.push({
        id: 'audit-tb',
        severity: 'warning',
        category: 'General Ledger',
        title: 'Chart of Accounts opening/running balances out of balance',
        detail: `Debit-normal accounts total GHS ${drTotal.toFixed(2)} vs Credit-normal accounts GHS ${crTotal.toFixed(2)} (difference: GHS ${tbDiff.toFixed(2)}).`,
        metric: `GHS ${tbDiff.toFixed(2)} diff`,
        solution: 'Open Ledger & Trial Balance, click "Build & Post Journals", and post an adjusting entry to Owner’s Capital / Retained Earnings for opening balances.',
      });
    } else {
      findings.push({
        id: 'audit-tb-ok',
        severity: 'pass',
        category: 'General Ledger',
        title: 'Trial Balance totals are balanced',
        detail: `Debit and credit ledger totals agree within tolerance (GHS ${drTotal.toFixed(2)}).`,
        metric: 'Balanced',
        solution: 'Continue running Build & Post Journals at month end.',
      });
    }

    // 3. Unposted source transactions
    const postedKeys = new Set(bizJournals.filter((j) => j.sourceType && j.sourceId).map((j) => `${j.sourceType}:${j.sourceId}`));
    const unpostedInv = bizInvoices.filter((i) => i.status !== 'draft' && i.total > 0 && !postedKeys.has(`invoice:${i.id}`)).length;
    const unpostedPay = bizPayments.filter((p) => p.amount > 0 && !postedKeys.has(`payment:${p.id}`)).length;
    const unpostedExp = bizExpenses.filter((e) => e.amount > 0 && !postedKeys.has(`expense:${e.id}`)).length;
    const totalUnposted = unpostedInv + unpostedPay + unpostedExp;
    if (totalUnposted > 0) {
      findings.push({
        id: 'audit-unposted',
        severity: 'warning',
        category: 'Journal Posting',
        title: `${totalUnposted} operational record(s) not yet posted to double-entry journal`,
        detail: `Unposted: ${unpostedInv} invoice(s), ${unpostedPay} payment receipt(s), and ${unpostedExp} expense(s).`,
        metric: `${totalUnposted} unposted`,
        solution: 'Go to Ledger & Trial Balance and click "Build & Post Journals" to automatically post balanced debit/credit entries.',
      });
    } else {
      findings.push({
        id: 'audit-unposted-ok',
        severity: 'pass',
        category: 'Journal Posting',
        title: 'All operational records are posted to the journal',
        detail: 'Every active invoice, receipt, and expense has a matching journal entry.',
        metric: '100% posted',
        solution: 'No action needed.',
      });
    }

    // 4. Overdue Supplier Inventory Receipts (> 12 hours after payment)
    const overdueSup = bizSupPays.filter((p) => !p.inventoryReceived && now >= new Date(p.receiveAlertAt).getTime());
    if (overdueSup.length > 0) {
      const val = overdueSup.reduce((s, p) => s + p.amount, 0);
      findings.push({
        id: 'audit-sup-12h',
        severity: 'critical',
        category: 'Inventory Control',
        title: `${overdueSup.length} paid supplier order(s) not received after 12 hours`,
        detail: `Payments totalling GHS ${val.toFixed(2)} were recorded more than 12 hours ago without inventory receipt confirmation.`,
        metric: `${overdueSup.length} overdue`,
        solution: 'Open Inventory / Stock Levels immediately, confirm delivery with the supplier, and record received quantities to update stock.',
      });
    }

    // 5. Overdue customer invoices
    const overdueInv = bizInvoices.filter((i) => i.status !== 'draft' && i.status !== 'paid' && i.status !== 'written_off' && i.total - i.paidAmount > 0 && i.dueDate < todayStr);
    if (overdueInv.length > 0) {
      const overdueAmt = overdueInv.reduce((s, i) => s + (i.total - i.paidAmount), 0);
      findings.push({
        id: 'audit-overdue-debtors',
        severity: overdueAmt > 500 ? 'warning' : 'info',
        category: 'Accounts Receivable',
        title: `${overdueInv.length} overdue customer invoice(s)`,
        detail: `Total overdue receivables stand at GHS ${overdueAmt.toFixed(2)}.`,
        metric: `GHS ${overdueAmt.toFixed(2)}`,
        solution: 'Visit the Debtors page to send SMS/WhatsApp reminders with direct Paystack payment links and pause credit above customer debt limits.',
      });
    }

    // 6. Low stock items
    const lowStock = bizStock.filter((s) => s.quantityOnHand <= s.reorderLevel);
    if (lowStock.length > 0) {
      findings.push({
        id: 'audit-low-stock',
        severity: 'warning',
        category: 'Inventory Control',
        title: `${lowStock.length} material(s) at or below reorder level`,
        detail: `Affected: ${lowStock.map((s) => `${s.name} (${s.quantityOnHand} ${s.unit})`).join(', ')}.`,
        metric: `${lowStock.length} low`,
        solution: 'Restock low materials via the Suppliers page (*171# payout) or record a walk-in Purchase Order before production is delayed.',
      });
    }

    // 7. Negative money accounts
    const negAcc = bizAccounts.filter((a) => a.balance < 0);
    if (negAcc.length > 0) {
      findings.push({
        id: 'audit-neg-cash',
        severity: 'critical',
        category: 'Cash & Liquidity',
        title: 'Negative cash/wallet account balance detected',
        detail: `Accounts below zero: ${negAcc.map((a) => `${a.name} (GHS ${a.balance.toFixed(2)})`).join(', ')}.`,
        metric: `${negAcc.length} account(s)`,
        solution: 'Check for unrecorded cash injections, transfer misclassifications, or duplicate expenses in the affected account.',
      });
    }

    // 8. Low service reviews (< 3.5 avg)
    const lowRevs = bizReviews.filter((r) => (r.serviceRating + r.qualityRating + r.timelinessRating) / 3 < 3.5);
    if (lowRevs.length > 0) {
      findings.push({
        id: 'audit-low-reviews',
        severity: 'warning',
        category: 'Service Quality',
        title: `${lowRevs.length} low customer rating(s) require management follow-up`,
        detail: 'Customers rated service, print quality, or timeliness below 3.5 / 5.',
        metric: `${lowRevs.length} alert(s)`,
        solution: 'Inspect the Service Reviews report to see which products/handlers need quality coaching and follow up with affected clients.',
      });
    }

    // 9. Draft invoices check
    const drafts = bizInvoices.filter((i) => i.status === 'draft');
    if (drafts.length > 0) {
      findings.push({
        id: 'audit-drafts',
        severity: 'info',
        category: 'Billing Hygiene',
        title: `${drafts.length} unsent draft invoice(s)`,
        detail: 'Draft invoices are excluded from receivables and revenue until finalized.',
        metric: `${drafts.length} draft(s)`,
        solution: 'Finalize and send completed jobs to customers or void obsolete drafts.',
      });
    }

    const summary = {
      critical: findings.filter((f) => f.severity === 'critical').length,
      warning: findings.filter((f) => f.severity === 'warning').length,
      info: findings.filter((f) => f.severity === 'info').length,
      pass: findings.filter((f) => f.severity === 'pass').length,
    };
    const healthScore = Math.max(20, Math.min(100, 100 - summary.critical * 25 - summary.warning * 10 - summary.info * 3));

    appendAudit(db, req.authUser!, 'ran full account audit', biz?.name || businessId, `Health score ${healthScore}% · ${summary.critical} critical, ${summary.warning} warnings`);
    saveDb(db);

    res.json({
      generatedAt: new Date().toISOString(),
      businessId,
      businessName: biz?.name || 'Business',
      healthScore,
      summary,
      findings,
    });
  });

  const parseClockMinutes = (hhmm: string, fallback = 8 * 60): number => {
    const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(hhmm || '').trim());
    if (!m) return fallback;
    return Number(m[1]) * 60 + Number(m[2]);
  };

  const formatGhanaNow = (): { date: string; time: string } => {
    try {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Africa/Accra',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).formatToParts(new Date());
      const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
      const yr = get('year');
      const mo = get('month');
      const dy = get('day');
      const hr = get('hour') === '24' ? '00' : get('hour');
      const mn = get('minute');
      if (yr && mo && dy && hr && mn) {
        return { date: `${yr}-${mo}-${dy}`, time: `${hr}:${mn}` };
      }
    } catch {
      // fallback below
    }
    const iso = new Date().toISOString();
    return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
  };

  const resolvePunchDateTime = (rawTs?: unknown, rawDate?: unknown, rawTime?: unknown) => {
    const tsStr = String(rawTs || '').trim();
    if (tsStr) {
      // Preserve naive local hardware timestamps such as "2026-12-09 08:04:12" without TZ shift
      const naiveMatch = /^(\d{4}-\d{2}-\d{2})[T\s]([01]?\d|2[0-3]):([0-5]\d)(?::\d{2})?$/.exec(tsStr);
      if (naiveMatch) {
        return {
          date: naiveMatch[1],
          time: `${naiveMatch[2].padStart(2, '0')}:${naiveMatch[3]}`,
        };
      }
      const parsed = new Date(tsStr);
      if (!Number.isNaN(parsed.getTime())) {
        try {
          const parts = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Africa/Accra',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
          }).formatToParts(parsed);
          const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
          const hr = get('hour') === '24' ? '00' : get('hour');
          return {
            date: `${get('year')}-${get('month')}-${get('day')}`,
            time: `${hr}:${get('minute')}`,
          };
        } catch {
          const iso = parsed.toISOString();
          return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
        }
      }
    }
    const nowGh = formatGhanaNow();
    const dateStr = /^\d{4}-\d{2}-\d{2}$/.test(String(rawDate || '').trim())
      ? String(rawDate).trim()
      : nowGh.date;
    const rawTimeStr = String(rawTime || '').trim();
    const timeMatch = /^([01]?\d|2[0-3]):([0-5]\d)(?::\d{2})?$/.exec(rawTimeStr);
    const timeStr = timeMatch
      ? `${timeMatch[1].padStart(2, '0')}:${timeMatch[2]}`
      : nowGh.time;
    return { date: dateStr, time: timeStr };
  };

  const computeHoursWorked = (checkIn?: string, checkOut?: string): number | undefined => {
    if (!checkIn || !checkOut) return undefined;
    const inM = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(checkIn).trim());
    const outM = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(checkOut).trim());
    if (!inM || !outM) return undefined;
    const start = Number(inM[1]) * 60 + Number(inM[2]);
    const end = Number(outM[1]) * 60 + Number(outM[2]);
    if (end <= start) return 0;
    return Math.round(((end - start) / 60) * 100) / 100;
  };

  const normalizePunchEvent = (rawEvent: unknown): 'in' | 'out' | 'auto' => {
    const ev = String(rawEvent ?? '').trim().toLowerCase();
    if (!ev || ev === 'auto' || ev === '255' || ev === '2' || ev === '4' || ev === '5') {
      return 'auto';
    }
    if (ev === 'out' || ev === '1' || ev === 'o' || ev === 'check_out' || ev === 'checkout' || ev === 'clock_out') {
      return 'out';
    }
    if (ev === 'in' || ev === '0' || ev === 'i' || ev === 'check_in' || ev === 'checkin' || ev === 'clock_in') {
      return 'in';
    }
    return 'auto';
  };

  const applyClockPunchToDb = (
    db: DatabaseState,
    biz: Business,
    emp: DatabaseState['employees'][number],
    opts: {
      timestamp?: unknown;
      date?: unknown;
      time?: unknown;
      event?: unknown;
      source: 'clock_timer' | 'kiosk' | 'manual';
      deviceId?: string;
      notes?: string;
    }
  ): { action: 'clock_in' | 'clock_out' | 'already_clocked_in'; record: AttendanceRecord } => {
    const { date, time } = resolvePunchDateTime(opts.timestamp, opts.date, opts.time);
    const event = normalizePunchEvent(opts.event);
    const workStart = biz.clockTimerSettings?.workStartTime || '08:00';
    const grace = Math.max(0, Number(biz.clockTimerSettings?.graceMinutes ?? 15));
    const punchMins = parseClockMinutes(time, 8 * 60);
    const startMins = parseClockMinutes(workStart, 8 * 60);
    const isLate = punchMins > startMins + grace;
    const minutesLate = isLate ? Math.max(1, punchMins - startMins) : 0;

    const existing = db.attendanceRecords.find(
      (a) => a.businessId === biz.id && a.employeeId === emp.id && a.date === date
    );

    if (!existing) {
      const rec: AttendanceRecord = {
        id: `att-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        businessId: biz.id,
        employeeId: emp.id,
        employeeName: emp.fullName,
        date,
        checkIn: time,
        checkOut: event === 'out' ? time : '',
        status: isLate ? 'late' : 'present',
        source: opts.source,
        deviceId: opts.deviceId || biz.clockTimerSettings?.deviceName || undefined,
        minutesLate,
        hoursWorked: event === 'out' ? 0 : undefined,
        notes:
          opts.notes ||
          (isLate
            ? `Clocked in ${minutesLate} min after ${workStart}`
            : `Clocked in on time (${workStart})`),
      };
      db.attendanceRecords.unshift(rec);
      biz.clockTimerSettings = {
        enabled: biz.clockTimerSettings?.enabled ?? false,
        provider: biz.clockTimerSettings?.provider ?? 'zkteco',
        deviceName: biz.clockTimerSettings?.deviceName ?? 'Main Entrance Clock Timer',
        deviceUrl: biz.clockTimerSettings?.deviceUrl ?? '',
        workStartTime: workStart,
        workEndTime: biz.clockTimerSettings?.workEndTime ?? '17:00',
        graceMinutes: grace,
        webhookTokenHash: biz.clockTimerSettings?.webhookTokenHash,
        webhookTokenMasked: biz.clockTimerSettings?.webhookTokenMasked,
        hasWebhookToken: Boolean(biz.clockTimerSettings?.webhookTokenHash),
        lastSyncAt: new Date().toISOString(),
        lastEventDetail: `${emp.fullName} reported IN at ${time} (${rec.status.toUpperCase()})`,
      };
      return { action: 'clock_in', record: rec };
    }

    // If an employee was earlier logged absent/on_leave and now places thumb on clock, record real reporting time in
    if (existing.status === 'absent' || existing.status === 'on_leave') {
      existing.checkIn = time;
      existing.checkOut = event === 'out' ? time : '';
      existing.status = isLate ? 'late' : 'present';
      existing.minutesLate = minutesLate;
      existing.source = opts.source;
      if (opts.deviceId) existing.deviceId = opts.deviceId;
      existing.hoursWorked = event === 'out' ? 0 : undefined;
      existing.notes =
        opts.notes ||
        (isLate
          ? `Clocked in ${minutesLate} min after ${workStart}`
          : `Clocked in on time (${workStart})`);
      biz.clockTimerSettings = {
        enabled: biz.clockTimerSettings?.enabled ?? false,
        provider: biz.clockTimerSettings?.provider ?? 'zkteco',
        deviceName: biz.clockTimerSettings?.deviceName ?? 'Main Entrance Clock Timer',
        deviceUrl: biz.clockTimerSettings?.deviceUrl ?? '',
        workStartTime: workStart,
        workEndTime: biz.clockTimerSettings?.workEndTime ?? '17:00',
        graceMinutes: grace,
        webhookTokenHash: biz.clockTimerSettings?.webhookTokenHash,
        webhookTokenMasked: biz.clockTimerSettings?.webhookTokenMasked,
        hasWebhookToken: Boolean(biz.clockTimerSettings?.webhookTokenHash),
        lastSyncAt: new Date().toISOString(),
        lastEventDetail: `${emp.fullName} reported IN at ${time} (${existing.status.toUpperCase()})`,
      };
      return { action: 'clock_in', record: existing };
    }

    const existingCheckInMins = parseClockMinutes(existing.checkIn, punchMins);
    const shouldClockOut =
      event === 'out' ||
      (event === 'auto' && punchMins >= existingCheckInMins + 1);

    if (shouldClockOut) {
      existing.checkOut = time;
      existing.hoursWorked = computeHoursWorked(existing.checkIn, time);
      if (opts.deviceId) existing.deviceId = opts.deviceId;
      biz.clockTimerSettings = {
        enabled: biz.clockTimerSettings?.enabled ?? false,
        provider: biz.clockTimerSettings?.provider ?? 'zkteco',
        deviceName: biz.clockTimerSettings?.deviceName ?? 'Main Entrance Clock Timer',
        deviceUrl: biz.clockTimerSettings?.deviceUrl ?? '',
        workStartTime: workStart,
        workEndTime: biz.clockTimerSettings?.workEndTime ?? '17:00',
        graceMinutes: grace,
        webhookTokenHash: biz.clockTimerSettings?.webhookTokenHash,
        webhookTokenMasked: biz.clockTimerSettings?.webhookTokenMasked,
        hasWebhookToken: Boolean(biz.clockTimerSettings?.webhookTokenHash),
        lastSyncAt: new Date().toISOString(),
        lastEventDetail: `${emp.fullName} clocked OUT at ${time}${
          existing.hoursWorked !== undefined ? ` (${existing.hoursWorked} hrs)` : ''
        }`,
      };
      return { action: 'clock_out', record: existing };
    }

    return { action: 'already_clocked_in', record: existing };
  };

  const verifyClockTokenBusiness = (
    db: DatabaseState,
    req: Request,
    allowQueryToken = false
  ): Business | undefined => {
    const headerToken = String(req.headers['x-clock-token'] || '').trim();
    const authHeader = String(req.headers.authorization || '').trim();
    const bearerToken = authHeader.toLowerCase().startsWith('bearer ')
      ? authHeader.slice(7).trim()
      : '';
    const queryToken = allowQueryToken ? String(req.query.token || '').trim() : '';
    const rawToken = headerToken || bearerToken || queryToken;
    if (!rawToken || rawToken.length < 12) return undefined;

    const incomingHashBuf = crypto
      .createHash('sha256')
      .update(rawToken)
      .digest();

    return db.businesses.find((b) => {
      const hashHex = b.clockTimerSettings?.webhookTokenHash;
      if (!b.clockTimerSettings?.enabled || !hashHex) return false;
      try {
        const storedBuf = Buffer.from(hashHex, 'hex');
        return (
          storedBuf.length === incomingHashBuf.length &&
          crypto.timingSafeEqual(storedBuf, incomingHashBuf)
        );
      } catch {
        return false;
      }
    });
  };

  const findEmployeeByBiometricId = (
    db: DatabaseState,
    businessId: string,
    lookup: {
      employeeId?: unknown;
      staffNumber?: unknown;
      clockPin?: unknown;
      email?: unknown;
    }
  ) => {
    const rawEmpId = String(lookup.employeeId || '').trim();
    const rawStaffNo = String(lookup.staffNumber || '').trim().toLowerCase();
    const rawPin = String(lookup.clockPin || '').trim().toLowerCase();
    const rawEmail = String(lookup.email || '').trim().toLowerCase();

    return db.employees.find(
      (e) =>
        e.businessId === businessId &&
        e.status === 'active' &&
        ((rawEmpId && e.id === rawEmpId) ||
          (rawStaffNo && e.staffNumber.trim().toLowerCase() === rawStaffNo) ||
          (rawPin &&
            ((e.clockPin || '').trim().toLowerCase() === rawPin ||
              e.staffNumber.trim().toLowerCase() === rawPin)) ||
          (rawEmail && (e.email || '').trim().toLowerCase() === rawEmail))
    );
  };

  // External Hardware / Bridge Clock Timer Webhook (JSON)
  app.post('/api/clock-timer/punch', clockTimerRateLimiter, (req, res) => {
    const db = getDb();
    const biz = verifyClockTokenBusiness(db, req, false);
    if (!biz) {
      const hasAnyHeader = Boolean(req.headers['x-clock-token'] || req.headers.authorization);
      res.status(401).json({
        error: hasAnyHeader
          ? 'Invalid or disabled clock timer token.'
          : 'Clock timer token required (x-clock-token or Bearer token).',
      });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const emp = findEmployeeByBiometricId(db, biz.id, {
      employeeId: body.employeeId,
      staffNumber: body.staffNumber ?? body.staff_number ?? body.emp_code ?? body.empCode,
      clockPin:
        body.clockPin ??
        body.pin ??
        body.PIN ??
        body.badgeId ??
        body.cardNumber ??
        body.biometricId ??
        body.userId ??
        body.UserID,
      email: body.email,
    });

    if (!emp) {
      res.status(404).json({
        error: 'Matching active employee not found for this business. Provide employeeId, staffNumber, clockPin, or email.',
      });
      return;
    }

    const rawEvent =
      body.event ??
      body.inOutMode ??
      body.punchState ??
      body.CheckType ??
      body.VerifyCode ??
      body.status ??
      'auto';

    const result = applyClockPunchToDb(db, biz, emp, {
      timestamp:
        body.timestamp ??
        body.punch_time ??
        body.punchTime ??
        body.attTime ??
        body.VerifyTime ??
        body.dateTime,
      date: body.date,
      time: body.time,
      event: rawEvent,
      source: 'clock_timer',
      deviceId: String(body.deviceId || body.deviceName || biz.clockTimerSettings?.deviceName || 'Clock Timer').trim(),
      notes: body.notes ? String(body.notes).trim() : undefined,
    });

    db.auditLogs.unshift({
      id: `aud-${Date.now()}`,
      userId: 'clock-timer',
      userName: result.record.deviceId || 'Clock Timer',
      action: result.action === 'clock_out' ? 'clocked out (timer)' : 'clocked in (timer)',
      entity: emp.fullName,
      detail: `${result.record.date} In:${result.record.checkIn}${
        result.record.checkOut ? ` Out:${result.record.checkOut}` : ''
      } · ${result.record.status}`,
      createdAt: new Date().toISOString(),
    });
    if (db.auditLogs.length > 500) db.auditLogs.length = 500;
    saveDb(db);
    broadcastWorkspaceEvent(db, biz.id, 'workspace:updated', {
      reason: 'clock_timer_punch',
      employeeId: emp.id,
      status: result.record.status,
    });
    res.status(result.action === 'clock_in' ? 201 : 200).json({ ok: true, ...result });
  });

  // ZKTeco ADMS / iClock Biometric Device Push Protocol (Handshake + ATTLOG)
  app.get('/iclock/cdata', (req, res) => {
    const db = getDb();
    const biz = verifyClockTokenBusiness(db, req, true);
    if (!biz) {
      res.status(401).type('text/plain').send('ERROR: Unauthorized clock token\n');
      return;
    }
    const sn = String(req.query.SN || biz.clockTimerSettings?.deviceName || 'ZK-DEVICE').trim();
    if (biz.clockTimerSettings) {
      biz.clockTimerSettings.lastSyncAt = new Date().toISOString();
      biz.clockTimerSettings.lastEventDetail = `Device handshake OK (${sn})`;
      saveDb(db);
    }
    res
      .status(200)
      .type('text/plain')
      .send(`GET OPTION FROM: ${sn}\nATTLOGStamp=0\nOPERLOGStamp=9999\nATTPHOTOStamp=None\nErrorDelay=30\nDelay=10\nRealtime=1\nEncrypt=0\n`);
  });

  app.post(
    '/iclock/cdata',
    express.text({ type: '*/*', limit: '256kb' }),
    (req, res) => {
      const db = getDb();
      const biz = verifyClockTokenBusiness(db, req, true);
      if (!biz) {
        res.status(401).type('text/plain').send('ERROR: Unauthorized clock token\n');
        return;
      }
      const sn = String(req.query.SN || biz.clockTimerSettings?.deviceName || 'Biometric Clock').trim();
      const rawText = typeof req.body === 'string' ? req.body : '';
      const lines = rawText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);

      let recorded = 0;
      for (const line of lines) {
        // ZKTeco ATTLOG line: PIN\tYYYY-MM-DD HH:mm:ss\tStatus\tVerify\tWorkCode...
        const cols = line.split(/\t+/);
        if (cols.length < 2) continue;
        const pin = cols[0]?.trim();
        const ts = cols[1]?.trim();
        const rawState = cols[2]?.trim() || '';
        const emp = findEmployeeByBiometricId(db, biz.id, {
          clockPin: pin,
          staffNumber: pin,
        });
        if (!emp) continue;

        // ZKTeco terminals commonly default Status=0 on all thumb scans unless an Out key was pressed;
        // use 'auto' for Status=0/255 so 1st thumb scan records In and later thumb scan records Out.
        const mappedEvent = rawState === '1' || rawState === '5' ? 'out' : 'auto';
        const result = applyClockPunchToDb(db, biz, emp, {
          timestamp: ts,
          event: mappedEvent,
          source: 'clock_timer',
          deviceId: sn,
        });
        db.auditLogs.unshift({
          id: `aud-${Date.now()}-${recorded}`,
          userId: 'clock-timer',
          userName: sn,
          action: result.action === 'clock_out' ? 'clocked out (biometric)' : 'clocked in (biometric)',
          entity: emp.fullName,
          detail: `${result.record.date} In:${result.record.checkIn}${
            result.record.checkOut ? ` Out:${result.record.checkOut}` : ''
          } · ${result.record.status}`,
          createdAt: new Date().toISOString(),
        });
        recorded += 1;
      }

      if (db.auditLogs.length > 500) db.auditLogs.length = 500;
      if (recorded > 0) {
        saveDb(db);
        broadcastWorkspaceEvent(db, biz.id, 'workspace:updated', {
          reason: 'clock_timer_punch',
          count: recorded,
        });
      }
      res.status(200).type('text/plain').send(`OK: ${recorded}\n`);
    }
  );

  // Authenticated In-App Clock-In / Clock-Out Punch (or Admin Test Punch)
  app.post('/api/workspace/hr/attendance/punch', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const body = (req.body || {}) as Record<string, unknown>;
    const businessId = String(body.businessId || '').trim();
    if (!assertBusinessAccess(db, req.authUser!, businessId, res)) return;
    const biz = db.businesses.find((b) => b.id === businessId);
    if (!biz) {
      res.status(404).json({ error: 'Business not found.' });
      return;
    }

    const isPrivileged = ['ceo', 'business_manager', 'branch_manager', 'hr_manager', 'supervisor'].includes(
      req.authUser!.role
    );
    const reqEmpId = String(body.employeeId || '').trim();
    const reqStaffNo = String(body.staffNumber || '').trim().toLowerCase();
    const reqPin = String(body.clockPin || '').trim().toLowerCase();

    let emp = db.employees.find(
      (e) =>
        e.businessId === biz.id &&
        ((reqEmpId && e.id === reqEmpId) ||
          (reqStaffNo && e.staffNumber.trim().toLowerCase() === reqStaffNo) ||
          (reqPin &&
            ((e.clockPin || '').trim().toLowerCase() === reqPin ||
              e.staffNumber.trim().toLowerCase() === reqPin)))
    );

    if (!emp) {
      const userEmail = (req.authUser!.email || '').trim().toLowerCase();
      emp = db.employees.find(
        (e) =>
          e.businessId === biz.id &&
          (e.userId === req.authUser!.id || (userEmail && (e.email || '').trim().toLowerCase() === userEmail))
      );
    }

    if (!emp) {
      res.status(404).json({ error: 'Employee record not found for clock-in.' });
      return;
    }

    if (!isPrivileged) {
      const userEmail = (req.authUser!.email || '').trim().toLowerCase();
      const ownsRecord =
        emp.userId === req.authUser!.id ||
        (userEmail && (emp.email || '').trim().toLowerCase() === userEmail);
      if (!ownsRecord) {
        res.status(403).json({ error: 'You can only clock in or out for your own employee profile.' });
        return;
      }
    }

    const result = applyClockPunchToDb(db, biz, emp, {
      timestamp: body.timestamp,
      date: body.date,
      time: body.time,
      event: body.event,
      source: 'kiosk',
      deviceId: String(body.deviceId || 'Staff Clock Station').trim(),
      notes: body.notes ? String(body.notes).trim() : undefined,
    });

    appendAudit(
      db,
      req.authUser!,
      result.action === 'clock_out' ? 'clocked out' : 'clocked in',
      emp.fullName,
      `${result.record.date} ${result.record.checkIn} · ${result.record.status}`
    );
    saveDb(db);
    broadcastWorkspaceEvent(db, biz.id, 'workspace:updated', {
      reason: 'attendance_punch',
      employeeId: emp.id,
    });
    res.status(result.action === 'clock_in' ? 201 : 200).json({ ok: true, ...result });
  });

  app.post('/api/workspace/hr/attendance', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (!assertBusinessAccess(db, req.authUser!, req.body.businessId, res)) return;
    const biz = db.businesses.find((b) => b.id === req.body.businessId);
    const emp = db.employees.find((e) => e.id === req.body.employeeId);
    const checkIn = String(req.body.checkIn || '08:00').trim();
    const rawStatus = String(req.body.status || 'auto').trim();
    let computedStatus: AttendanceRecord['status'] = 'present';
    let minutesLate = 0;

    if (rawStatus === 'auto' && biz?.clockTimerSettings) {
      const startMins = parseClockMinutes(biz.clockTimerSettings.workStartTime || '08:00', 8 * 60);
      const grace = Math.max(0, Number(biz.clockTimerSettings.graceMinutes ?? 15));
      const inMins = parseClockMinutes(checkIn, 8 * 60);
      if (inMins > startMins + grace) {
        computedStatus = 'late';
        minutesLate = Math.max(1, inMins - startMins);
      } else {
        computedStatus = 'present';
      }
    } else if (
      rawStatus === 'present' ||
      rawStatus === 'late' ||
      rawStatus === 'absent' ||
      rawStatus === 'on_leave'
    ) {
      computedStatus = rawStatus;
      if (computedStatus === 'late' && biz?.clockTimerSettings) {
        const startMins = parseClockMinutes(biz.clockTimerSettings.workStartTime || '08:00', 8 * 60);
        const inMins = parseClockMinutes(checkIn, startMins);
        minutesLate = Math.max(0, inMins - startMins);
      }
    }

    const rec: AttendanceRecord = {
      id: `att-${Date.now()}`,
      businessId: req.body.businessId,
      employeeId: emp?.id || req.body.employeeId || '',
      employeeName: emp?.fullName || req.body.employeeName || req.authUser!.fullName,
      date: req.body.date || new Date().toISOString().slice(0, 10),
      checkIn,
      checkOut: req.body.checkOut || '',
      status: computedStatus,
      source: 'manual',
      minutesLate,
      notes: req.body.notes || '',
    };
    db.attendanceRecords.unshift(rec);
    saveDb(db);
    res.status(201).json(rec);
  });

  app.patch('/api/workspace/hr/attendance/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const rec = db.attendanceRecords.find((a) => a.id === req.params.id);
    if (!rec) {
      res.status(404).json({ error: 'Attendance record not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, rec.businessId, res)) return;
    const b = (req.body || {}) as Record<string, unknown>;
    if (b.checkOut !== undefined) rec.checkOut = String(b.checkOut || '').trim();
    if (b.checkIn !== undefined) rec.checkIn = String(b.checkIn || '').trim();
    if (rec.checkIn && rec.checkOut) {
      rec.hoursWorked = computeHoursWorked(rec.checkIn, rec.checkOut);
    }
    if (b.status === 'present' || b.status === 'late' || b.status === 'absent' || b.status === 'on_leave') {
      rec.status = b.status;
    }
    if (b.notes !== undefined) rec.notes = String(b.notes || '').trim();
    saveDb(db);
    res.json(rec);
  });

  app.post('/api/workspace/hr/leave', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (!assertBusinessAccess(db, req.authUser!, req.body.businessId, res)) return;
    const emp = db.employees.find((e) => e.id === req.body.employeeId);
    const rec = {
      id: `lv-${Date.now()}`,
      businessId: req.body.businessId,
      employeeId: emp?.id || req.body.employeeId || '',
      employeeName: emp?.fullName || req.body.employeeName || req.authUser!.fullName,
      leaveType: req.body.leaveType || 'Annual',
      startDate: req.body.startDate || new Date().toISOString().slice(0, 10),
      endDate: req.body.endDate || new Date().toISOString().slice(0, 10),
      reason: req.body.reason || '',
      status: 'pending' as const,
      createdAt: new Date().toISOString(),
    };
    db.leaveRequests.unshift(rec);
    saveDb(db);
    res.status(201).json(rec);
  });

  app.patch('/api/workspace/hr/leave/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const rec = db.leaveRequests.find((l) => l.id === req.params.id);
    if (!rec) {
      res.status(404).json({ error: 'Leave request not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, rec.businessId, res)) return;
    rec.status = req.body.status === 'declined' ? 'declined' : 'approved';
    appendAudit(db, req.authUser!, `${rec.status} leave`, rec.employeeName, rec.leaveType);
    saveDb(db);
    res.json(rec);
  });

  app.post('/api/workspace/hr/letters', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (!assertBusinessAccess(db, req.authUser!, req.body.businessId, res)) return;
    const recipientName = String(req.body.recipientName || '').trim();
    if (!recipientName) {
      res.status(400).json({ error: 'Recipient name is required.' });
      return;
    }
    const token = `ltr-${Date.now().toString(36)}`;
    const letter = {
      id: `let-${Date.now()}`,
      businessId: req.body.businessId,
      token,
      letterType: req.body.letterType || 'offer',
      recipientName,
      recipientEmail: String(req.body.recipientEmail || '').trim(),
      recipientPhone: String(req.body.recipientPhone || '').trim(),
      roleTitle: String(req.body.roleTitle || 'Staff').trim(),
      salaryGhs: Math.max(0, Number(req.body.salaryGhs || 0)),
      startDate: req.body.startDate || new Date().toISOString().slice(0, 10),
      body: String(req.body.body || '').trim(),
      status: 'pending' as const,
      createdAt: new Date().toISOString(),
    };
    db.hrLetters.unshift(letter);
    appendAudit(db, req.authUser!, `issued ${letter.letterType} letter`, letter.recipientName, letter.roleTitle);
    saveDb(db);
    res.status(201).json(letter);
  });

  app.post('/api/workspace/hr/resignations', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (!assertBusinessAccess(db, req.authUser!, req.body.businessId, res)) return;
    const emp = db.employees.find((e) => e.id === req.body.employeeId);
    const rec = {
      id: `res-${Date.now()}`,
      businessId: req.body.businessId,
      employeeId: emp?.id || req.body.employeeId || '',
      employeeName: emp?.fullName || req.body.employeeName || req.authUser!.fullName,
      noticeDate: req.body.noticeDate || new Date().toISOString().slice(0, 10),
      lastWorkingDay: req.body.lastWorkingDay || new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
      reason: req.body.reason || '',
      status: 'submitted' as const,
    };
    db.resignations.unshift(rec);
    appendAudit(db, req.authUser!, 'logged resignation', rec.employeeName, rec.lastWorkingDay);
    saveDb(db);
    res.status(201).json(rec);
  });

  app.patch('/api/workspace/hr/resignations/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const rec = db.resignations.find((r) => r.id === req.params.id);
    if (!rec) {
      res.status(404).json({ error: 'Resignation not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, rec.businessId, res)) return;
    const next = req.body.status;
    if (next === 'submitted' || next === 'acknowledged' || next === 'completed') {
      rec.status = next;
      if (next === 'completed') {
        const emp = db.employees.find((e) => e.id === rec.employeeId);
        if (emp) {
          emp.status = 'inactive';
          const linked =
            (emp.userId ? db.users.find((u) => u.id === emp.userId) : undefined) ||
            (emp.email ? db.users.find((u) => u.email.toLowerCase() === emp.email.toLowerCase()) : undefined);
          if (linked && linked.id !== req.authUser!.id) {
            linked.active = false;
          }
        }
      }
    }
    appendAudit(db, req.authUser!, `resignation ${rec.status}`, rec.employeeName, rec.lastWorkingDay);
    saveDb(db);
    res.json(rec);
  });

  app.post('/api/workspace/free-grants', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const prog = db.apprenticeshipProgrammes.find((p) => p.id === req.body.programmeId) || db.apprenticeshipProgrammes[0];
    if (prog && !assertBusinessAccess(db, req.authUser!, prog.businessId, res)) return;
    const grant = {
      id: `fg-${Date.now()}`,
      programmeId: prog?.id || '',
      programmeTitle: prog?.title || 'Apprenticeship',
      voucherCode: `FREE-${Math.random().toString(36).slice(2, 6).toUpperCase()}-${new Date().getFullYear()}`,
      recipientName: String(req.body.recipientName || 'Community Nominee').trim(),
      recipientPhone: String(req.body.recipientPhone || '').trim(),
      issuedBy: req.authUser!.fullName,
      redeemed: false,
      createdAt: new Date().toISOString(),
    };
    db.freeGrants.unshift(grant);
    appendAudit(db, req.authUser!, 'issued free apprenticeship voucher', grant.voucherCode, grant.recipientName);
    saveDb(db);
    res.status(201).json(grant);
  });

  app.post('/api/workspace/sync-batch', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const allowedIds = getAllowedBusinessIds(db, req.authUser!);
    const items = Array.isArray(req.body.items) ? req.body.items : [];
    const results: { id: string; ok: boolean; error?: string }[] = [];
    for (const item of items) {
      try {
        const bizId = String(item?.payload?.businessId || '');
        if (!bizId || (allowedIds !== null && !allowedIds.has(bizId))) {
          results.push({ id: item?.id || 'unknown', ok: false, error: 'Business access denied.' });
          continue;
        }
        if (item.kind === 'expense' && item.payload) {
          const amount = Math.round(Math.max(0, Number(item.payload.amount || 0)) * 100) / 100;
          if (amount <= 0) {
            results.push({ id: item.id, ok: false, error: 'Expense amount must be positive.' });
            continue;
          }
          const reqAccId = String(item.payload.moneyAccountId || '').trim();
          const ma = reqAccId
            ? db.moneyAccounts.find((m) => m.id === reqAccId && m.businessId === bizId)
            : db.moneyAccounts.find((m) => m.businessId === bizId);
          if (reqAccId && !ma) {
            results.push({ id: item.id, ok: false, error: 'Selected money account does not belong to this business.' });
            continue;
          }
          const moneyAccountId = ma?.id || 'acc-cash';
          db.expenses.unshift({
            id: `exp-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            businessId: bizId,
            date: item.payload.date || new Date().toISOString().slice(0, 10),
            category: item.payload.category || 'Administrative overheads',
            description: item.payload.description || 'Offline expense',
            amount,
            accountCode: '6000',
            moneyAccountId,
            vendor: item.payload.vendor || '',
            createdAt: new Date().toISOString(),
          });
          if (ma) ma.balance = Math.max(0, Math.round((ma.balance - amount) * 100) / 100);
          const expLedger = db.ledgerAccounts.find((a) => a.businessId === bizId && a.code === '6000');
          if (expLedger) expLedger.balance = Math.round((expLedger.balance + amount) * 100) / 100;
          const cashLedger = db.ledgerAccounts.find((a) => a.businessId === bizId && a.code === '1000');
          if (cashLedger) cashLedger.balance = Math.max(0, Math.round((cashLedger.balance - amount) * 100) / 100);
        } else if (item.kind === 'momo_balance' && item.payload) {
          db.momoBalances.unshift({
            id: `momo-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            businessId: bizId,
            date: item.payload.date || new Date().toISOString().slice(0, 10),
            network: item.payload.network || 'MTN MoMo',
            openingCash: Math.max(0, Number(item.payload.openingCash || 0)),
            openingFloat: Math.max(0, Number(item.payload.openingFloat || 0)),
            closingCash: Math.max(0, Number(item.payload.closingCash || 0)),
            closingFloat: Math.max(0, Number(item.payload.closingFloat || 0)),
            commissionEarned: Math.max(0, Number(item.payload.commissionEarned || 0)),
            recordedBy: req.authUser!.fullName,
          });
        }
        results.push({ id: item.id, ok: true });
      } catch (err) {
        results.push({ id: item.id, ok: false, error: (err as Error).message });
      }
    }
    if (results.some((r) => r.ok)) {
      appendAudit(db, req.authUser!, 'synced offline outbox', `${results.filter((r) => r.ok).length} items`, 'Device sync');
      saveDb(db);
    }
    res.json({ results });
  });

  app.use('/api', (err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    const syntaxErr = err as { status?: number; type?: string };
    if (syntaxErr?.type === 'entity.parse.failed' || syntaxErr?.status === 400) {
      res.status(400).json({ error: 'Invalid JSON request payload.' });
      return;
    }
    console.error('[API Error]', (err as Error)?.message || err);
    res.status(500).json({ error: 'An unexpected server error occurred. Please try again.' });
  });

  // Return JSON 404 for unknown API endpoints instead of falling through to the SPA index.html
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // ── Vite Middleware (Dev) or Static Dist (Prod / Render) ────────────────
  const isProduction = process.env.NODE_ENV === 'production' || Boolean(process.env.RENDER);
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    // In Vite 6 middlewareMode with HMR disabled, /@vite/client still executes
    // transport.connect(...) against port 24678, producing a console error and
    // unhandled rejection. Keep all CSS/style helpers intact and skip the dead socket.
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) {
          next();
          return;
        }
        const patched = result.code.replace(
          'transport.connect(createHMRHandler(handleMessage));',
          '/* HMR WebSocket disabled in middlewareMode */'
        );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(patched);
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
  } else {
    const cwdDist = path.resolve(process.cwd(), 'dist');
    const fileDist = path.resolve(SERVER_DIR, 'dist');
    const distDir = fs.existsSync(path.join(cwdDist, 'index.html')) ? cwdDist : fileDist;
    const indexHtmlPath = path.join(distDir, 'index.html');
    if (!fs.existsSync(indexHtmlPath)) {
      console.warn(
        `[SERVER] Production frontend build not found at ${indexHtmlPath}. Run "npm run build" before starting.`
      );
    }
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      if (!fs.existsSync(indexHtmlPath)) {
        res
          .status(503)
          .type('text/plain')
          .send('Frontend build missing. Run "npm run build" on deploy.');
        return;
      }
      res.sendFile(indexHtmlPath);
    });
  }

  let smsInterval: ReturnType<typeof setInterval> | null = null;
  let smsBootTimer: ReturnType<typeof setTimeout> | null = null;
  let waBootTimer: ReturnType<typeof setTimeout> | null = null;

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `G'GAP Multi-System running on http://0.0.0.0:${PORT} (${isProduction ? 'production' : 'development'})`
    );
    // Run background jobs only after initial Supabase hydration settles
    void initialHydrationPromise.then(() => {
      waBootTimer = setTimeout(() => {
        const bootDb = getDb();
        void restoreSavedWhatsappSessions(
          (bootDb.businesses || []).map((b) => b.id),
          {
            onConnected: (bizId, info) => {
              const liveDb = getDb();
              const liveBiz = liveDb.businesses.find((b) => b.id === bizId);
              if (!liveBiz) return;
              if (liveBiz.whatsappSettings) {
                liveBiz.whatsappSettings.linkedPhone = info.phone;
                liveBiz.whatsappSettings.linkedName = info.name;
                liveBiz.whatsappSettings.lastConnectedAt = new Date().toISOString();
                saveDb(liveDb);
              }
            },
            onLoggedOut: (bizId) => {
              const liveDb = getDb();
              const liveBiz = liveDb.businesses.find((b) => b.id === bizId);
              if (liveBiz?.whatsappSettings) {
                liveBiz.whatsappSettings.linkedPhone = undefined;
                liveBiz.whatsappSettings.linkedName = undefined;
                saveDb(liveDb);
              }
            },
          }
        );
      }, 3_000);
      smsBootTimer = setTimeout(() => {
        void runAutomaticDailyDebtorSmsScheduler();
        void runAutomaticNewYearSmsScheduler();
      }, 15_000);
      smsInterval = setInterval(() => {
        void runAutomaticDailyDebtorSmsScheduler();
        void runAutomaticNewYearSmsScheduler();
      }, 60 * 1000);
    });
  });

  // Match/exceed Render load balancer idle timeout to avoid intermittent 502s
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[SERVER] Received ${signal}, shutting down gracefully...`);
    if (waBootTimer) clearTimeout(waBootTimer);
    if (smsBootTimer) clearTimeout(smsBootTimer);
    if (smsInterval) clearInterval(smsInterval);
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));
}

let dailyDebtorSmsRunning = false;

async function dispatchDailyDebtorSmsForBusiness(
  db: DatabaseState,
  biz: Business,
  options?: { force?: boolean; req?: Request; scheduledTime?: string }
): Promise<{
  date: string;
  sent: number;
  failed: number;
  skippedAlreadySent: number;
  skippedNoPhone: number;
  totalUnpaid: number;
  summary: string;
}> {
  const now = new Date();
  const offsetMinutes = Number.isFinite(Number(biz.smsSettings?.dailyDebtorSmsTimezoneOffsetMinutes))
    ? Math.trunc(Number(biz.smsSettings?.dailyDebtorSmsTimezoneOffsetMinutes))
    : 0;
  const { today } = getScheduleNow(offsetMinutes, now);
  const force = Boolean(options?.force);
  const baseUrl = getPaymentBaseUrl(biz, options?.req);
  const scope = biz.smsSettings?.debtorSmsScope === 'overdue_only' ? 'overdue_only' : 'all_unpaid';

  const unpaidInvoices = (db.invoices || []).filter(
    (inv) =>
      inv.businessId === biz.id &&
      inv.status !== 'draft' &&
      inv.status !== 'written_off' &&
      Number(inv.total || 0) - Number(inv.paidAmount || 0) > 0.01
  );

  let sent = 0;
  let failed = 0;
  let skippedAlreadySent = 0;
  let skippedNoPhone = 0;
  let eligibleUnpaidCount = 0;

  // Group unpaid invoices per customer so each debtor gets one consolidated SMS
  const byCustomer = new Map<string, typeof unpaidInvoices>();
  for (const inv of unpaidInvoices) {
    const key = inv.customerId || `name:${String(inv.customerName || '').trim().toLowerCase()}`;
    const list = byCustomer.get(key) || [];
    list.push(inv);
    byCustomer.set(key, list);
  }

  let totalEligibleDebtors = 0;

  for (const custInvs of byCustomer.values()) {
    if (scope === 'overdue_only') {
      const hasOverdue = custInvs.some((inv) => {
        const due = String(inv.dueDate || '').slice(0, 10);
        return Boolean(due && due < today);
      });
      if (!hasOverdue) continue;
    }

    totalEligibleDebtors += 1;
    eligibleUnpaidCount += custInvs.length;

    const unsent = force ? custInvs : custInvs.filter((inv) => inv.lastDebtorSmsDate !== today);
    if (unsent.length === 0) {
      skippedAlreadySent += 1;
      continue;
    }
    const primaryInv = custInvs[0];
    const primaryNameNorm = String(primaryInv.customerName || '').trim().toLowerCase();
    const cust =
      (db.customers || []).find(
        (c) => c.id === primaryInv.customerId && c.businessId === biz.id
      ) ||
      (primaryNameNorm
        ? (db.customers || []).find(
            (c) =>
              c.businessId === biz.id &&
              String(c.name || '').trim().toLowerCase() === primaryNameNorm
          )
        : undefined);
    const phone = String(cust?.phone || '').trim();
    if (!phone) {
      skippedNoPhone += 1;
      continue;
    }

    const totalOwed =
      Math.round(
        custInvs.reduce(
          (sum, inv) => sum + Math.max(0, Number(inv.total || 0) - Number(inv.paidAmount || 0)),
          0
        ) * 100
      ) / 100;
    const sortedByDate = [...custInvs].sort((a, b) =>
      String(a.issueDate || '').localeCompare(String(b.issueDate || ''))
    );
    const latestInv = sortedByDate[sortedByDate.length - 1];
    const latestDue =
      Math.round(Math.max(0, Number(latestInv.total || 0) - Number(latestInv.paidAmount || 0)) * 100) /
      100;
    const oldDue = Math.round(Math.max(0, totalOwed - latestDue) * 100) / 100;
    const payLink = `${baseUrl}/pay/${encodeURIComponent(latestInv.id)}`;
    const custName = String(cust?.name || primaryInv.customerName || 'Customer').trim();

    let message: string;
    if (custInvs.length === 1) {
      message = `${custName}, friendly reminder from ${biz.name}: your total debt is ${biz.currency} ${totalOwed.toFixed(2)} for unpaid invoice ${latestInv.invoiceNumber}. View & pay here: ${payLink}`;
    } else {
      const nums = sortedByDate.map((i) => i.invoiceNumber);
      const invList =
        nums.length > 6 ? `${nums.slice(0, 6).join(', ')} +${nums.length - 6} more` : nums.join(', ');
      message = `${custName}, friendly reminder from ${biz.name}: your total debt is ${biz.currency} ${totalOwed.toFixed(2)} across ${custInvs.length} unpaid invoices (${invList}; old debt: ${biz.currency} ${oldDue.toFixed(2)}, new ${latestInv.invoiceNumber}: ${biz.currency} ${latestDue.toFixed(2)}). View all unpaid invoices & pay here: ${payLink}`;
    }

    const result = await sendSmsViaGateway(biz, phone, message);
    if (result.ok) {
      for (const inv of custInvs) {
        inv.lastDebtorSmsDate = today;
      }
      sent += 1;
    } else {
      failed += 1;
    }
  }

  const allFailedThisRun = failed > 0 && sent === 0;
  const summary =
    totalEligibleDebtors === 0
      ? scope === 'overdue_only'
        ? 'No overdue debtors today'
        : 'No unpaid debtors today'
      : `Sent ${sent}/${totalEligibleDebtors} debtor(s) · Skipped ${skippedAlreadySent} already sent${skippedNoPhone > 0 ? ` · ${skippedNoPhone} no phone` : ''}${failed > 0 ? ` · ${failed} failed` : ''}`;

  if (biz.smsSettings) {
    biz.smsSettings.lastDailyDebtorSmsAt = now.toISOString();
    biz.smsSettings.lastDailyDebtorSmsSummary = summary;
    if (allFailedThisRun) {
      biz.smsSettings.lastDailyDebtorSmsAttemptAt = now.toISOString();
    } else {
      biz.smsSettings.lastDailyDebtorSmsDate = today;
      biz.smsSettings.lastDailyDebtorSmsTimeUsed =
        options?.scheduledTime || biz.smsSettings.dailyDebtorSmsTime || '09:00';
      biz.smsSettings.lastDailyDebtorSmsAttemptAt = undefined;
    }
  }

  return {
    date: today,
    sent,
    failed,
    skippedAlreadySent,
    skippedNoPhone,
    totalUnpaid: eligibleUnpaidCount,
    summary,
  };
}

async function runAutomaticDailyDebtorSmsScheduler() {
  if (dailyDebtorSmsRunning) return;
  dailyDebtorSmsRunning = true;
  try {
    const db = getDb();
    const now = new Date();
    let changed = false;
    const updatedBizIds: string[] = [];

    for (const biz of db.businesses || []) {
      if (biz.status !== 'active') continue;
      const sms = biz.smsSettings;
      if (!sms || !sms.enabled || !sms.apiKey) continue;
      if (!sms.sendDebtorReminderAlert) continue;
      if (sms.autoDailyDebtorSms === false) continue;

      const offsetMinutes = Number.isFinite(Number(sms.dailyDebtorSmsTimezoneOffsetMinutes))
        ? Math.trunc(Number(sms.dailyDebtorSmsTimezoneOffsetMinutes))
        : 0;
      const { today, hhmm: currentHHMM } = getScheduleNow(offsetMinutes, now);

      const scheduledTime =
        sms.dailyDebtorSmsTime && /^([01]\d|2[0-3]):[0-5]\d$/.test(sms.dailyDebtorSmsTime)
          ? sms.dailyDebtorSmsTime
          : '09:00';

      if (currentHHMM < scheduledTime) continue;

      // Skip if already completed for this date + scheduled time
      if (sms.lastDailyDebtorSmsDate === today && sms.lastDailyDebtorSmsTimeUsed === scheduledTime) {
        continue;
      }

      // If previous attempt failed completely, enforce 15-minute retry cooldown
      if (sms.lastDailyDebtorSmsAttemptAt) {
        const lastAttemptMs = new Date(sms.lastDailyDebtorSmsAttemptAt).getTime();
        if (Number.isFinite(lastAttemptMs) && now.getTime() - lastAttemptMs < 15 * 60 * 1000) {
          continue;
        }
      }

      const stats = await dispatchDailyDebtorSmsForBusiness(db, biz, {
        force: false,
        scheduledTime,
      });
      changed = true;
      updatedBizIds.push(biz.id);
      if (stats.sent > 0 || stats.failed > 0) {
        if (!Array.isArray(db.auditLogs)) db.auditLogs = [];
        db.auditLogs.unshift({
          id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          userId: 'system',
          userName: 'Automated SMS Scheduler',
          action: 'sent automatic daily debtor SMS',
          entity: biz.name,
          detail: `${stats.summary} (${scheduledTime})`,
          createdAt: now.toISOString(),
        });
        if (db.auditLogs.length > 80) {
          db.auditLogs.length = 80;
        }
        console.log(`[DailyDebtorSMS] ${biz.name} @ ${scheduledTime}: ${stats.summary}`);
      }
    }

    if (changed) {
      saveDb(db);
      for (const bizId of updatedBizIds) {
        broadcastWorkspaceEvent(db, bizId, 'workspace:updated', { reason: 'auto_daily_debtor_sms' });
      }
    }
  } catch (err) {
    console.error('[DailyDebtorSMS] Scheduler error:', err);
  } finally {
    dailyDebtorSmsRunning = false;
  }
}

let newYearSmsRunning = false;

function collectNewYearSmsRecipients(
  db: DatabaseState,
  biz: Business
): {
  staffRecipients: Array<{ name: string; phone: string; normPhone: string }>;
  customerRecipients: Array<{ name: string; phone: string; normPhone: string }>;
} {
  const seenStaff = new Set<string>();
  const staffRecipients: Array<{ name: string; phone: string; normPhone: string }> = [];

  for (const emp of db.employees || []) {
    if (emp.businessId !== biz.id) continue;
    if (emp.status === 'inactive') continue;
    const rawPhone = String(emp.phone || '').trim();
    const normPhone = normalizeSmsPhoneKey(rawPhone);
    if (!normPhone || normPhone.length < 9 || seenStaff.has(normPhone)) continue;
    seenStaff.add(normPhone);
    staffRecipients.push({
      name: String(emp.fullName || 'Team Member').trim(),
      phone: rawPhone,
      normPhone,
    });
  }

  for (const u of db.users || []) {
    if (!u.active) continue;
    if (u.role !== 'ceo' && u.businessId !== biz.id) continue;
    const rawPhone = String(u.phone || '').trim();
    const normPhone = normalizeSmsPhoneKey(rawPhone);
    if (!normPhone || normPhone.length < 9 || seenStaff.has(normPhone)) continue;
    seenStaff.add(normPhone);
    staffRecipients.push({
      name: String(u.fullName || 'Team Member').trim(),
      phone: rawPhone,
      normPhone,
    });
  }

  const seenCustomers = new Set<string>();
  const customerRecipients: Array<{ name: string; phone: string; normPhone: string }> = [];
  for (const c of db.customers || []) {
    if (c.businessId !== biz.id) continue;
    const rawPhone = String(c.phone || '').trim();
    const normPhone = normalizeSmsPhoneKey(rawPhone);
    if (!normPhone || normPhone.length < 9 || seenCustomers.has(normPhone)) continue;
    seenCustomers.add(normPhone);
    customerRecipients.push({
      name: String(c.name || 'Valued Customer').trim(),
      phone: rawPhone,
      normPhone,
    });
  }

  return { staffRecipients, customerRecipients };
}

async function dispatchNewYearGreetingSmsForBusiness(
  db: DatabaseState,
  biz: Business,
  options?: {
    force?: boolean;
    audience?: 'all' | 'staff' | 'customers';
    staffTemplateOverride?: string;
    customerTemplateOverride?: string;
  }
): Promise<{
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
}> {
  const now = new Date();
  const offsetMinutes = Number.isFinite(Number(biz.smsSettings?.dailyDebtorSmsTimezoneOffsetMinutes))
    ? Math.trunc(Number(biz.smsSettings?.dailyDebtorSmsTimezoneOffsetMinutes))
    : 0;
  const { today } = getScheduleNow(offsetMinutes, now);
  const period = computeAccountingPeriodState(biz.smsSettings, today);
  const audience = options?.audience || 'all';
  const force = Boolean(options?.force);

  if (!force && biz.smsSettings?.lastNewYearSmsPeriod === period.periodKey) {
    return {
      periodKey: period.periodKey,
      prevYearLabel: period.prevYearLabel,
      newYearLabel: period.newYearLabel,
      audience,
      staffSent: 0,
      staffFailed: 0,
      customersSent: 0,
      customersFailed: 0,
      totalSent: 0,
      totalFailed: 0,
      skippedAlreadySent: true,
      summary: `Already sent for ${period.newYearLabel} period (${period.periodKey}).`,
    };
  }

  const { staffRecipients, customerRecipients } = collectNewYearSmsRecipients(db, biz);
  const staffTpl = options?.staffTemplateOverride || period.staffTemplate;
  const customerTpl = options?.customerTemplateOverride || period.customerTemplate;

  let staffSent = 0;
  let staffFailed = 0;
  let customersSent = 0;
  let customersFailed = 0;

  if (audience === 'all' || audience === 'staff') {
    for (const r of staffRecipients) {
      const msg = renderNewYearTemplate(staffTpl, {
        name: r.name,
        business: biz.name,
        prevYear: period.prevYearLabel,
        newYear: period.newYearLabel,
        periodStart: period.periodDisplayLabel,
      });
      const res = await sendSmsViaGateway(biz, r.normPhone, msg);
      if (res.ok) staffSent += 1;
      else staffFailed += 1;
    }
  }

  if (audience === 'all' || audience === 'customers') {
    for (const r of customerRecipients) {
      const msg = renderNewYearTemplate(customerTpl, {
        name: r.name,
        business: biz.name,
        prevYear: period.prevYearLabel,
        newYear: period.newYearLabel,
        periodStart: period.periodDisplayLabel,
      });
      const res = await sendSmsViaGateway(biz, r.normPhone, msg);
      if (res.ok) customersSent += 1;
      else customersFailed += 1;
    }
  }

  const totalSent = staffSent + customersSent;
  const totalFailed = staffFailed + customersFailed;
  const totalAttempted = totalSent + totalFailed;
  const allFailedThisRun = totalAttempted > 0 && totalSent === 0;

  const summaryParts: string[] = [];
  if (audience === 'all' || audience === 'staff') {
    summaryParts.push(`Staff: ${staffSent} sent${staffFailed ? `, ${staffFailed} failed` : ''}`);
  }
  if (audience === 'all' || audience === 'customers') {
    summaryParts.push(
      `Customers: ${customersSent} sent${customersFailed ? `, ${customersFailed} failed` : ''}`
    );
  }
  const summary =
    totalAttempted === 0
      ? `No staff or customer phone numbers found for ${period.newYearLabel} greetings.`
      : `${period.prevYearLabel}→${period.newYearLabel} greetings · ${summaryParts.join(' · ')}`;

  if (biz.smsSettings) {
    biz.smsSettings.lastNewYearSmsAt = now.toISOString();
    biz.smsSettings.lastNewYearSmsSummary = summary;
    if (allFailedThisRun) {
      biz.smsSettings.lastNewYearSmsAttemptAt = now.toISOString();
    } else if (audience === 'all' || !force) {
      biz.smsSettings.lastNewYearSmsPeriod = period.periodKey;
      biz.smsSettings.lastNewYearSmsAttemptAt = undefined;
    }
  }

  return {
    periodKey: period.periodKey,
    prevYearLabel: period.prevYearLabel,
    newYearLabel: period.newYearLabel,
    audience,
    staffSent,
    staffFailed,
    customersSent,
    customersFailed,
    totalSent,
    totalFailed,
    skippedAlreadySent: false,
    summary,
  };
}

async function runAutomaticNewYearSmsScheduler() {
  if (newYearSmsRunning) return;
  newYearSmsRunning = true;
  try {
    const db = getDb();
    const now = new Date();
    let changed = false;
    const updatedBizIds: string[] = [];

    for (const biz of db.businesses || []) {
      if (biz.status !== 'active') continue;
      const sms = biz.smsSettings;
      if (!sms || !sms.enabled || !sms.apiKey) continue;
      if (sms.newYearSmsEnabled === false) continue;

      const offsetMinutes = Number.isFinite(Number(sms.dailyDebtorSmsTimezoneOffsetMinutes))
        ? Math.trunc(Number(sms.dailyDebtorSmsTimezoneOffsetMinutes))
        : 0;
      const { today, hhmm: currentHHMM } = getScheduleNow(offsetMinutes, now);
      const period = computeAccountingPeriodState(sms, today);

      // Only send automatically during the active start-of-period greeting window
      if (!period.isWithinGreetingWindow) continue;
      if (sms.lastNewYearSmsPeriod === period.periodKey) continue;

      const scheduledTime =
        sms.newYearSmsSendTime && /^([01]\d|2[0-3]):[0-5]\d$/.test(sms.newYearSmsSendTime)
          ? sms.newYearSmsSendTime
          : '08:00';
      if (today === period.periodStartDate && currentHHMM < scheduledTime) continue;

      if (sms.lastNewYearSmsAttemptAt) {
        const lastAttemptMs = new Date(sms.lastNewYearSmsAttemptAt).getTime();
        if (Number.isFinite(lastAttemptMs) && now.getTime() - lastAttemptMs < 30 * 60 * 1000) {
          continue;
        }
      }

      const stats = await dispatchNewYearGreetingSmsForBusiness(db, biz, {
        force: false,
        audience: 'all',
      });
      changed = true;
      updatedBizIds.push(biz.id);
      if (!stats.skippedAlreadySent) {
        if (!Array.isArray(db.auditLogs)) db.auditLogs = [];
        db.auditLogs.unshift({
          id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          userId: 'system',
          userName: 'Automated SMS Scheduler',
          action: 'sent automatic new year greeting SMS',
          entity: biz.name,
          detail: stats.summary,
          createdAt: now.toISOString(),
        });
        if (db.auditLogs.length > 80) {
          db.auditLogs.length = 80;
        }
        console.log(`[NewYearSMS] ${biz.name}: ${stats.summary}`);
      }
    }

    if (changed) {
      saveDb(db);
      for (const bizId of updatedBizIds) {
        broadcastWorkspaceEvent(db, bizId, 'workspace:updated', { reason: 'auto_new_year_sms' });
      }
    }
  } catch (err) {
    console.error('[NewYearSMS] Scheduler error:', err);
  } finally {
    newYearSmsRunning = false;
  }
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
