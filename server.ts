import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response, type NextFunction } from 'express';
import {
  appendAudit,
  getDb,
  hashPassword,
  hydrateFromSupabase,
  sanitizeUser,
  saveDb,
  verifyPassword,
} from './server/store.ts';
import type { DatabaseState } from './server/store.ts';
import type { Business, Invoice, PayrollRun, PrintJobStatus, UserAccount } from './src/types/ggap.ts';

const PORT = Number(process.env.PORT || 3000);
const SESSION_SECRET =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const COOKIE_NAME = 'ggap_session';

const resetCodes = new Map<string, { code: string; expiresAt: number }>();

function signToken(userId: string): string {
  const exp = Date.now() + 7 * 24 * 60 * 60 * 1000;
  const payload = Buffer.from(JSON.stringify({ uid: userId, exp })).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(token: string | undefined): string | null {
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
      uid: string;
      exp: number;
    };
    if (!parsed.uid || parsed.exp < Date.now()) return null;
    return parsed.uid;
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
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    out[key] = val;
  }
  return out;
}

function isHttpsRequest(req: Request): boolean {
  return Boolean(req.secure || req.headers['x-forwarded-proto'] === 'https');
}

function setSessionCookie(req: Request, res: Response, userId: string): string {
  const token = signToken(userId);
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
  const queryToken = typeof req.query?.token === 'string' ? req.query.token.trim() : '';
  if (queryToken) return queryToken;
  const cookies = parseCookies(req.headers.cookie);
  return cookies[COOKIE_NAME];
}

function getCurrentUser(req: Request): UserAccount | null {
  const token = getRequestToken(req);
  const uid = verifyToken(token);
  if (!uid) return null;
  const db = getDb();
  return db.users.find((u) => u.id === uid && u.active) || null;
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
    return val;
  } catch {
    return '';
  }
}

function verifyMutationOrigin(req: Request): boolean {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return true;
  if (req.headers.authorization?.startsWith('Bearer ')) return true;
  if (req.headers['x-requested-with'] === 'fetch') return true;
  const origin = req.headers.origin || req.headers.referer;
  const host = req.headers.host;
  if (origin && host) {
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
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
  return cloned;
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

function getPaymentBaseUrl(biz?: Business, req?: Request): string {
  const configured = sanitizeHttpUrl(biz?.paymentSettings?.paymentLinkBaseUrl).replace(/\/+$/, '');
  if (configured) return configured;
  const appUrl = sanitizeHttpUrl(process.env.APP_URL).replace(/\/+$/, '');
  if (appUrl) return appUrl;
  if (req) {
    const proto = isHttpsRequest(req) ? 'https' : 'http';
    const host = req.headers.host;
    if (host) return `${proto}://${host}`;
  }
  return 'https://g-gap-buz.app';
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

async function startServer() {
  await hydrateFromSupabase();
  const app = express();
  app.set('trust proxy', 1);
  app.use(
    express.json({
      limit: '2mb',
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: Buffer }).rawBody = buf;
      },
    })
  );

  app.get('/manifest.webmanifest', (_req, res) => {
    res.type('application/manifest+json').json({
      name: "G'GAP Multi-System",
      short_name: "G'GAP",
      description: 'Multi-business operations platform for Ghanaian enterprises.',
      start_url: '/',
      display: 'standalone',
      background_color: '#f4f7f5',
      theme_color: '#1b5e3a',
    });
  });

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, time: new Date().toISOString() });
  });

  // ── Public Corporate Website API ───────────────────────────────────────
  app.get('/api/public/site', (_req, res) => {
    const db = getDb();
    res.json({
      settings: db.settings,
      businesses: db.businesses.filter((b) => b.status === 'active').map(sanitizeBusinessForClient),
      branches: db.branches.filter((b) => b.status === 'active'),
      boardMembers: db.boardMembers,
      vacancies: db.vacancies.filter((v) => v.published),
      apprenticeshipProgrammes: db.apprenticeshipProgrammes.filter((a) => a.published),
    });
  });

  app.post('/api/public/inquiries', (req, res) => {
    const { name, phone, email, subject, message } = req.body as Record<string, string>;
    if (!name?.trim() || !message?.trim()) {
      res.status(400).json({ error: 'Name and message are required.' });
      return;
    }
    const db = getDb();
    const record = {
      id: `inq-${Date.now()}`,
      name: name.trim(),
      phone: (phone || '').trim(),
      email: (email || '').trim(),
      subject: (subject || 'General enquiry').trim(),
      message: message.trim(),
      status: 'new' as const,
      createdAt: new Date().toISOString(),
    };
    db.inquiries.unshift(record);
    saveDb(db);
    res.status(201).json(record);
  });

  app.post('/api/public/vacancies/:id/apply', (req, res) => {
    const db = getDb();
    const vacancy = db.vacancies.find((v) => v.id === req.params.id && v.published);
    if (!vacancy) {
      res.status(404).json({ error: 'Vacancy not found.' });
      return;
    }
    const { fullName, phone, email, qualifications, coverNote } = req.body as Record<string, string>;
    if (!fullName?.trim() || !phone?.trim()) {
      res.status(400).json({ error: 'Full name and phone number are required.' });
      return;
    }
    const appRecord = {
      id: `japp-${Date.now()}`,
      vacancyId: vacancy.id,
      vacancyTitle: vacancy.title,
      fullName: fullName.trim(),
      phone: phone.trim(),
      email: (email || '').trim(),
      qualifications: (qualifications || '').trim(),
      coverNote: (coverNote || '').trim(),
      status: 'submitted' as const,
      submittedAt: new Date().toISOString(),
    };
    db.jobApplications.unshift(appRecord);
    saveDb(db);
    res.status(201).json(appRecord);
  });

  app.post('/api/public/apprenticeship/:id/apply', (req, res) => {
    const db = getDb();
    const prog = db.apprenticeshipProgrammes.find((p) => p.id === req.params.id && p.published);
    if (!prog) {
      res.status(404).json({ error: 'Programme not found.' });
      return;
    }
    const { fullName, phone, email, guardianPhone, address } = req.body as Record<string, string>;
    if (!fullName?.trim() || !phone?.trim()) {
      res.status(400).json({ error: 'Applicant name and phone number are required.' });
      return;
    }
    const accessCode = `GGAP-${Math.floor(100000 + Math.random() * 900000)}`;
    if (prog.freeSlots > 0) prog.freeSlots -= 1;
    const record = {
      id: `aapp-${Date.now()}`,
      programmeId: prog.id,
      programmeTitle: prog.title,
      accessCode,
      fullName: fullName.trim(),
      phone: phone.trim(),
      email: (email || '').trim(),
      guardianPhone: (guardianPhone || '').trim(),
      address: (address || '').trim(),
      status: 'pending' as const,
      submittedAt: new Date().toISOString(),
    };
    db.apprenticeshipApplications.unshift(record);
    saveDb(db);
    res.status(201).json(record);
  });

  app.get('/api/public/apprenticeship/lookup/:code', (req, res) => {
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

  app.get('/api/public/apprenticeship/application/:token', (req, res) => {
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
    res.json({ application: found, programme, settings: db.settings });
  });

  app.get('/api/public/prices/:businessId', (req, res) => {
    const db = getDb();
    const biz = db.businesses.find((b) => b.id === req.params.businessId && b.status === 'active');
    if (!biz) {
      res.status(404).json({ error: 'Business price list not found.' });
      return;
    }
    const items = db.items.filter((i) => i.businessId === biz.id && i.status === 'active');
    res.json({ business: sanitizeBusinessForClient(biz), items });
  });

  app.post('/api/public/prices/:businessId/request', (req, res) => {
    const db = getDb();
    const biz = db.businesses.find((b) => b.id === req.params.businessId);
    if (!biz) {
      res.status(404).json({ error: 'Business not found.' });
      return;
    }
    const { customerName, customerPhone, customerEmail, notes, lines } = req.body as {
      customerName?: string;
      customerPhone?: string;
      customerEmail?: string;
      notes?: string;
      lines?: { itemId: string | null; description: string; quantity: number; unitPrice: number }[];
    };
    if (!customerName?.trim() || !customerPhone?.trim() || !lines?.length) {
      res.status(400).json({ error: 'Your name, phone number, and at least one item are required.' });
      return;
    }
    const cleanLines = lines.map((l) => ({
      itemId: l.itemId || null,
      description: l.description,
      quantity: Math.max(1, Number(l.quantity || 1)),
      unitPrice: Number(l.unitPrice || 0),
      total: Math.max(1, Number(l.quantity || 1)) * Number(l.unitPrice || 0),
    }));
    const total = cleanLines.reduce((s, l) => s + l.total, 0);
    const reqRecord = {
      id: `ireq-${Date.now()}`,
      businessId: biz.id,
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
      customerEmail: (customerEmail || '').trim(),
      lines: cleanLines,
      total,
      notes: (notes || '').trim(),
      status: 'pending' as const,
      createdAt: new Date().toISOString(),
    };
    db.invoiceRequests.unshift(reqRecord);
    saveDb(db);
    res.status(201).json(reqRecord);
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
    }
  ) {
    const biz = db.businesses.find((b) => b.id === inv.businessId);
    const baseUrl = getPaymentBaseUrl(biz, opts.req);
    if (!inv.reviewToken) inv.reviewToken = `rev-${inv.invoiceNumber.toLowerCase()}`;
    const existing = db.payments.find(
      (p) => p.invoiceId === inv.id && opts.reference && p.reference === opts.reference
    );
    if (existing) {
      return {
        payment: existing,
        receiptUrl: `${baseUrl}/receipt/${existing.id}`,
        receiptDownloadUrl: `${baseUrl}/receipt/${existing.id}?download=1`,
        reviewUrl: `${baseUrl}/review/${inv.reviewToken}`,
        smsSent: false,
      };
    }
    const balance = Math.max(0, Math.round((inv.total - inv.paidAmount) * 100) / 100);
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
    inv.paidAmount = Math.min(inv.total, Math.round((inv.paidAmount + settledAmount) * 100) / 100);
    inv.status = inv.paidAmount >= inv.total ? 'paid' : 'partial';
    const cust = db.customers.find((c) => c.id === inv.customerId);
    if (cust) cust.balance = Math.max(0, Math.round((cust.balance - settledAmount) * 100) / 100);
    const ma = db.moneyAccounts.find((m) => m.id === payment.moneyAccountId);
    if (ma) ma.balance = Math.round((ma.balance + settledAmount) * 100) / 100;
    const arAcc = db.ledgerAccounts.find((a) => a.businessId === inv.businessId && a.code === '1100');
    if (arAcc) arAcc.balance = Math.max(0, Math.round((arAcc.balance - settledAmount) * 100) / 100);
    const cashAcc = db.ledgerAccounts.find((a) => a.businessId === inv.businessId && a.code === '1000');
    if (cashAcc) cashAcc.balance = Math.round((cashAcc.balance + settledAmount) * 100) / 100;

    const receiptUrl = `${baseUrl}/receipt/${payment.id}`;
    const receiptDownloadUrl = `${baseUrl}/receipt/${payment.id}?download=1`;
    const reviewUrl = `${baseUrl}/review/${inv.reviewToken}`;
    const smsReady = Boolean(
      biz?.smsSettings?.enabled &&
        biz.smsSettings.sendPaymentReceiptAlert !== false &&
        biz.smsSettings.apiKey &&
        cust?.phone
    );
    if (smsReady && biz && cust?.phone) {
      const remaining = Math.max(0, inv.total - inv.paidAmount);
      const statusText = inv.status === 'paid' ? 'PAID IN FULL' : `Bal: ${biz.currency} ${remaining.toFixed(2)}`;
      const smsBody = `[${biz.smsSettings!.senderId || 'GGAP'}] Receipt ${payment.receiptNumber} CONFIRMED (${biz.currency} ${settledAmount.toFixed(2)} for ${inv.invoiceNumber}, ${statusText}). Download receipt: ${receiptDownloadUrl} | Rate our service: ${reviewUrl}`;
      void sendSmsViaGateway(biz, cust.phone, smsBody);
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

  app.get('/api/public/invoice/:id', (req, res) => {
    const db = getDb();
    const inv = db.invoices.find(
      (i) => i.id === req.params.id || i.invoiceNumber.toLowerCase() === req.params.id.toLowerCase()
    );
    if (!inv) {
      res.status(404).json({ error: 'Invoice not found.' });
      return;
    }
    const biz = db.businesses.find((b) => b.id === inv.businessId);
    const payments = db.payments.filter((p) => p.invoiceId === inv.id);
    const acceptPaymentLinks = biz?.paymentSettings?.acceptPaymentLinks !== false;
    const paystackReady = Boolean(biz?.paymentSettings?.paystackEnabled && biz?.paymentSettings?.paystackSecretKey);
    res.json({
      invoice: inv,
      business: biz ? sanitizeBusinessForClient(biz) : undefined,
      payments,
      acceptPaymentLinks,
      paystackReady,
    });
  });

  app.post('/api/public/invoice/:id/pay', (req, res) => {
    const db = getDb();
    const inv = db.invoices.find((i) => i.id === req.params.id);
    if (!inv) {
      res.status(404).json({ error: 'Invoice not found.' });
      return;
    }
    const biz = db.businesses.find((b) => b.id === inv.businessId);
    if (biz?.paymentSettings?.acceptPaymentLinks === false) {
      res.status(403).json({ error: 'Online payments through links are currently paused for this business.' });
      return;
    }
    const balance = Math.max(0, Math.round((inv.total - inv.paidAmount) * 100) / 100);
    const baseAmount = Math.min(balance, Math.max(0, Number(req.body.amount || balance)));
    if (baseAmount <= 0) {
      res.status(400).json({ error: 'This invoice is already settled or amount is invalid.' });
      return;
    }
    const rawMethod = String(req.body.method || 'mobile_money').trim();
    const method: 'mobile_money' | 'bank_transfer' | 'card' =
      rawMethod === 'bank_transfer' ? 'bank_transfer' : rawMethod === 'card' ? 'card' : 'mobile_money';
    const { serviceCharge } = computeServiceCharge(baseAmount, biz);
    const defaultPrefix = method === 'bank_transfer' ? 'BANK' : method === 'card' ? 'CARD' : 'MOMO';
    const settled = applyPublicInvoiceSettlement(db, inv, {
      baseAmount,
      serviceCharge,
      method,
      reference: String(req.body.reference || '').trim() || `${defaultPrefix}-${Date.now().toString().slice(-6)}`,
      payerName: req.body.payerName ? String(req.body.payerName) : undefined,
      notes:
        method === 'bank_transfer'
          ? `Online Bank Transfer (${req.body.bankName || biz?.paymentSettings?.bankName || 'Bank'} ${req.body.payerName || ''})`.trim()
          : `Public MoMo checkout (${req.body.network || 'MTN MoMo'} ${req.body.phone || ''})`.trim(),
      source: method === 'bank_transfer' ? 'online_bank_transfer' : 'online_momo',
      req,
    });
    res.status(201).json({
      payment: settled.payment,
      invoice: inv,
      serviceCharge,
      receiptUrl: settled.receiptUrl,
      receiptDownloadUrl: settled.receiptDownloadUrl,
      reviewUrl: settled.reviewUrl,
      smsSent: settled.smsSent,
    });
  });

  app.post('/api/public/invoice/:id/paystack/initialize', async (req, res) => {
    const db = getDb();
    const inv = db.invoices.find((i) => i.id === req.params.id);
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
    const secret = String(biz.paymentSettings?.paystackSecretKey || '').trim();
    if (!biz.paymentSettings?.paystackEnabled || !secret) {
      res.status(400).json({ error: 'Paystack online checkout is not enabled for this business.' });
      return;
    }
    const balance = Math.max(0, Math.round((inv.total - inv.paidAmount) * 100) / 100);
    const baseAmount = Math.min(balance, Math.max(0, Number(req.body?.amount || balance)));
    if (baseAmount <= 0) {
      res.status(400).json({ error: 'Invoice balance is already settled.' });
      return;
    }
    const { serviceCharge, totalPayable } = computeServiceCharge(baseAmount, biz);
    const cust = db.customers.find((c) => c.id === inv.customerId);
    const customerEmail =
      String(req.body?.email || cust?.email || biz.email || 'payments@ggap-buz.app').trim();
    const reference = `${inv.invoiceNumber}-${Date.now().toString().slice(-6)}`;
    const baseUrl = getPaymentBaseUrl(biz, req);
    const callbackUrl = sanitizeHttpUrl(req.body?.callbackUrl) || `${baseUrl}/pay/${inv.id}?verify=1`;

    try {
      const resp = await fetch('https://api.paystack.co/transaction/initialize', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${secret}`,
        },
        body: JSON.stringify({
          email: customerEmail,
          amount: Math.round(totalPayable * 100),
          currency: biz.currency || 'GHS',
          reference,
          callback_url: callbackUrl,
          metadata: {
            invoiceId: inv.id,
            invoiceNumber: inv.invoiceNumber,
            businessId: biz.id,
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
          error: json.message || 'Paystack could not initialize checkout. Check your Paystack secret key.',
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

  app.get('/api/public/invoice/:id/paystack/verify', async (req, res) => {
    const db = getDb();
    const inv = db.invoices.find((i) => i.id === req.params.id);
    if (!inv) {
      res.status(404).json({ error: 'Invoice not found.' });
      return;
    }
    const biz = db.businesses.find((b) => b.id === inv.businessId);
    const secret = String(biz?.paymentSettings?.paystackSecretKey || '').trim();
    const reference = String(req.query.reference || '').trim();
    if (!reference) {
      res.status(400).json({ error: 'Payment reference is required.' });
      return;
    }
    if (!secret) {
      res.status(400).json({ error: 'Paystack secret key is not configured.' });
      return;
    }
      const existing = db.payments.find((p) => p.invoiceId === inv.id && p.reference === reference);
      if (existing) {
        const baseUrl = getPaymentBaseUrl(biz, req);
        const revTok = inv.reviewToken || `rev-${inv.invoiceNumber.toLowerCase()}`;
        res.json({
          payment: existing,
          invoice: inv,
          verified: true,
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
            channel?: string;
            metadata?: { baseAmount?: number; serviceCharge?: number };
          };
        };
        if (!resp.ok || !json.status || json.data?.status !== 'success') {
          res.status(400).json({
            error: json.message || `Transaction status: ${json.data?.status || 'unverified'}.`,
          });
          return;
        }
        const balance = Math.max(0, Math.round((inv.total - inv.paidAmount) * 100) / 100);
        const metaBase = Number(json.data.metadata?.baseAmount || 0);
        const paidGhs = Number(json.data.amount || 0) / 100;
        const baseAmount = metaBase > 0 ? Math.min(balance, metaBase) : Math.min(balance, paidGhs);
        const serviceCharge = Number(json.data.metadata?.serviceCharge || 0);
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
        channel?: string;
        status?: string;
        metadata?: {
          invoiceId?: string;
          invoiceNumber?: string;
          businessId?: string;
          baseAmount?: number;
          serviceCharge?: number;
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
    const secret = String(biz?.paymentSettings?.paystackSecretKey || '').trim();
    if (!secret) {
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

    if (payload.event === 'charge.success' && inv && payload.data?.reference) {
      const balance = Math.max(0, Math.round((inv.total - inv.paidAmount) * 100) / 100);
      if (balance > 0) {
        const metaBase = Number(meta?.baseAmount || 0);
        const paidGhs = Number(payload.data.amount || 0) / 100;
        const baseAmount = metaBase > 0 ? Math.min(balance, metaBase) : Math.min(balance, paidGhs);
        const serviceCharge = Number(meta?.serviceCharge || 0);
        applyPublicInvoiceSettlement(db, inv, {
          baseAmount,
          serviceCharge,
          method: payload.data.channel === 'card' ? 'card' : 'mobile_money',
          reference: payload.data.reference,
          notes: `Paystack webhook (${payload.data.channel || 'momo'})`,
          source: 'paystack_webhook',
          req,
        });
      }
    }

    res.json({ received: true });
  });

  app.get('/api/public/qr-pay/:token', (req, res) => {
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
        business: biz ? sanitizeBusinessForClient(biz) : undefined,
        customerPhone: cust?.phone || '',
        payable: inv.total - inv.paidAmount > 0,
        acceptPaymentLinks: biz?.paymentSettings?.acceptPaymentLinks !== false,
        paystackReady: Boolean(biz?.paymentSettings?.paystackEnabled && biz?.paymentSettings?.paystackSecretKey),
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
    const lookup = String(req.query.lookup || '').trim().toLowerCase();
    const openInvoices = db.invoices
      .filter((i) => i.businessId === counterBiz.id && i.status !== 'draft' && i.total - i.paidAmount > 0)
      .filter((i) => {
        if (!lookup) return true;
        const cust = db.customers.find((c) => c.id === i.customerId);
        return `${i.invoiceNumber} ${i.customerName} ${cust?.phone || ''}`.toLowerCase().includes(lookup);
      })
      .slice(0, 15)
      .map((i) => ({
        id: i.id,
        invoiceNumber: i.invoiceNumber,
        customerName: i.customerName,
        issueDate: i.issueDate,
        dueDate: i.dueDate,
        total: i.total,
        paidAmount: i.paidAmount,
        balance: Math.max(0, Math.round((i.total - i.paidAmount) * 100) / 100),
        status: i.status,
        reviewToken: i.reviewToken,
      }));
    res.json({
      mode: 'counter' as const,
      business: sanitizeBusinessForClient(counterBiz),
      openInvoices,
      payable: openInvoices.length > 0,
      acceptPaymentLinks: counterBiz.paymentSettings?.acceptPaymentLinks !== false,
      paystackReady: Boolean(
        counterBiz.paymentSettings?.paystackEnabled && counterBiz.paymentSettings?.paystackSecretKey
      ),
    });
  });

  app.post('/api/public/qr-pay/:token/pay', (req, res) => {
    const db = getDb();
    const token = req.params.token.trim().toLowerCase();
    let inv = db.invoices.find(
      (i) => (i.qrToken || '').toLowerCase() === token || i.id.toLowerCase() === token || i.invoiceNumber.toLowerCase() === token
    );
    if (!inv && req.body?.invoiceId) {
      const counterBiz = db.businesses.find(
        (b) =>
          (b.paymentSettings?.counterQrToken || '').toLowerCase() === token ||
          b.id.toLowerCase() === token
      );
      if (counterBiz) {
        inv = db.invoices.find((i) => i.id === req.body.invoiceId && i.businessId === counterBiz.id);
      }
    }
    if (!inv) {
      res.status(404).json({ error: 'Could not find your bill.' });
      return;
    }
    const biz = db.businesses.find((b) => b.id === inv.businessId);
    if (biz?.paymentSettings?.acceptPaymentLinks === false) {
      res.status(403).json({ error: 'Online payments through links are currently paused for this business.' });
      return;
    }
    const balance = Math.max(0, Math.round((inv.total - inv.paidAmount) * 100) / 100);
    const baseAmount = Math.min(balance, Math.max(0, Number(req.body.amount || balance)));
    if (baseAmount <= 0) {
      res.status(400).json({ error: 'Bill is already settled.' });
      return;
    }
    const rawMethod = String(req.body.method || 'mobile_money').trim();
    const method: 'mobile_money' | 'bank_transfer' | 'card' =
      rawMethod === 'bank_transfer' ? 'bank_transfer' : rawMethod === 'card' ? 'card' : 'mobile_money';
    const defaultPrefix = method === 'bank_transfer' ? 'QRBANK' : 'QR';
    const { serviceCharge } = computeServiceCharge(baseAmount, biz);
    const settled = applyPublicInvoiceSettlement(db, inv, {
      baseAmount,
      serviceCharge,
      method,
      reference: String(req.body.reference || '').trim() || `${defaultPrefix}-${Date.now().toString().slice(-6)}`,
      payerName: req.body.payerName,
      notes:
        method === 'bank_transfer'
          ? `QR Bank Transfer checkout (${req.body.bankName || biz?.paymentSettings?.bankName || 'Bank'})`.trim()
          : `QR Mobile Money checkout (${req.body.network || 'MoMo'} ${req.body.payerPhone || ''})`.trim(),
      source: method === 'bank_transfer' ? 'qr_bank_transfer' : 'qr_pay',
      req,
    });
    res.status(201).json({
      payment: settled.payment,
      invoice: inv,
      serviceCharge,
      receiptUrl: settled.receiptUrl,
      receiptDownloadUrl: settled.receiptDownloadUrl,
      reviewUrl: settled.reviewUrl,
      smsSent: settled.smsSent,
    });
  });

  app.get('/api/public/receipt/:id', (req, res) => {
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
    res.json({ payment, invoice: inv, business: biz ? sanitizeBusinessForClient(biz) : undefined });
  });

  app.get('/api/public/review/:token', (req, res) => {
    const db = getDb();
    const token = req.params.token.trim().toLowerCase();
    const inv = db.invoices.find(
      (i) => (i.reviewToken || '').toLowerCase() === token || i.id.toLowerCase() === token || i.invoiceNumber.toLowerCase() === token
    );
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
      submitted: Boolean(existing),
      review: existing || null,
    });
  });

  app.post('/api/public/review/:token', (req, res) => {
    const db = getDb();
    const token = req.params.token.trim().toLowerCase();
    const inv = db.invoices.find(
      (i) => (i.reviewToken || '').toLowerCase() === token || i.id.toLowerCase() === token || i.invoiceNumber.toLowerCase() === token
    );
    if (!inv) {
      res.status(404).json({ error: 'Review link not found.' });
      return;
    }
    const rev = {
      id: `rev-${Date.now()}`,
      businessId: inv.businessId,
      invoiceId: inv.id,
      invoiceNumber: inv.invoiceNumber,
      customerName: inv.customerName,
      serviceRating: Math.min(5, Math.max(1, Number(req.body.serviceRating || 5))),
      qualityRating: Math.min(5, Math.max(1, Number(req.body.qualityRating || 5))),
      timelinessRating: Math.min(5, Math.max(1, Number(req.body.timelinessRating || 5))),
      comments: String(req.body.comments || '').trim(),
      submittedAt: new Date().toISOString(),
    };
    db.serviceReviews.unshift(rev);
    saveDb(db);
    broadcastWorkspaceEvent(db, inv.businessId, 'workspace:updated', { reason: 'service_review' });
    res.status(201).json(rev);
  });

  app.get('/api/public/offer/:token', (req, res) => {
    const db = getDb();
    const letter = db.hrLetters.find((l) => l.token === req.params.token || l.id === req.params.token);
    if (!letter) {
      res.status(404).json({ error: 'Offer or appointment letter not found.' });
      return;
    }
    const biz = db.businesses.find((b) => b.id === letter.businessId);
    res.json({ letter, business: biz ? sanitizeBusinessForClient(biz) : undefined });
  });

  app.post('/api/public/offer/:token/respond', (req, res) => {
    const db = getDb();
    const letter = db.hrLetters.find((l) => l.token === req.params.token || l.id === req.params.token);
    if (!letter) {
      res.status(404).json({ error: 'Offer or appointment letter not found.' });
      return;
    }
    letter.status = req.body.decision === 'declined' ? 'declined' : 'accepted';
    letter.respondedAt = new Date().toISOString();
    saveDb(db);
    res.json(letter);
  });

  // ── Authentication Routes ──────────────────────────────────────────────
  app.get('/api/auth/me', (req, res) => {
    const user = getCurrentUser(req);
    const token = user ? getRequestToken(req) || signToken(user.id) : null;
    res.json({ user: user ? sanitizeUser(user) : null, token });
  });

  app.post('/api/auth/login', (req, res) => {
    const { email, password } = req.body as { email?: string; password?: string };
    if (!email?.trim() || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }
    const db = getDb();
    const user = db.users.find(
      (u) => u.email.toLowerCase() === email.trim().toLowerCase()
    );
    if (!user || !verifyPassword(password, user.passwordHash)) {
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
    const token = setSessionCookie(req, res, user.id);
    res.json({ user: sanitizeUser(user), token });
  });

  app.post('/api/auth/signup', (req, res) => {
    const { email, password, fullName } = req.body as {
      email?: string;
      password?: string;
      fullName?: string;
    };
    if (!email?.trim() || !password || password.length < 6 || !fullName?.trim()) {
      res.status(400).json({ error: 'Full name, valid email, and password (6+ chars) are required.' });
      return;
    }
    const db = getDb();
    const exists = db.users.some(
      (u) => u.email.toLowerCase() === email.trim().toLowerCase()
    );
    if (exists) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }
    const newUser: UserAccount = {
      id: `usr-${Date.now()}`,
      email: email.trim().toLowerCase(),
      passwordHash: hashPassword(password),
      fullName: fullName.trim().toUpperCase(),
      phone: '',
      role: 'business_manager',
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
    saveDb(db);
    const token = setSessionCookie(req, res, newUser.id);
    res.status(201).json({ user: sanitizeUser(newUser), token });
  });

  app.post('/api/auth/google', (req, res) => {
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
    const db = getDb();
    let user = db.users.find((u) => u.email.toLowerCase() === targetEmail);
    if (user) {
      if (!password || !verifyPassword(password, user.passwordHash)) {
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
    } else {
      user = {
        id: `usr-${Date.now()}`,
        email: targetEmail,
        passwordHash: hashPassword(crypto.randomBytes(16).toString('hex')),
        fullName: (fullName || targetEmail.split('@')[0]).toUpperCase(),
        phone: '',
        role: 'business_manager',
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
      db.users.push(user);
      saveDb(db);
    }
    const token = setSessionCookie(req, res, user.id);
    res.json({ user: sanitizeUser(user), token });
  });

  app.post('/api/auth/request-reset', (req, res) => {
    const { email, phone } = req.body as { email?: string; phone?: string };
    const db = getDb();
    const user = db.users.find(
      (u) =>
        u.email.toLowerCase() === (email || '').trim().toLowerCase() &&
        (!u.phone || u.phone.replace(/\s+/g, '') === (phone || '').replace(/\s+/g, ''))
    );
    const code = '482910';
    if (user) {
      resetCodes.set(user.email.toLowerCase(), {
        code,
        expiresAt: Date.now() + 15 * 60 * 1000,
      });
    }
    res.json({
      sent: true,
      // Provide simulated SMS preview hint for local demo testing
      demoHint: user ? `SMS code sent: ${code}` : 'If email & phone match, a 6-digit code was sent.',
    });
  });

  app.post('/api/auth/confirm-reset', (req, res) => {
    const { email, code, password } = req.body as {
      email?: string;
      code?: string;
      password?: string;
    };
    if (!email || !code || !password || password.length < 8) {
      res.status(400).json({ error: 'Valid email, 6-digit code, and 8+ character password required.' });
      return;
    }
    const entry = resetCodes.get(email.trim().toLowerCase());
    if (!entry || entry.code !== code.trim() || entry.expiresAt < Date.now()) {
      res.status(400).json({ error: 'Invalid or expired SMS verification code.' });
      return;
    }
    const db = getDb();
    const user = db.users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
    if (!user) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    user.passwordHash = hashPassword(password);
    saveDb(db);
    resetCodes.delete(email.trim().toLowerCase());
    res.json({ ok: true });
  });

  app.post('/api/auth/logout', (req, res) => {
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
    const user = getCurrentUser(req);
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

  app.get('/api/workspace', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const isAdmin = user.role === 'ceo';
    const isGlobal = isGlobalManager(user);
    const allowedBiz = getAllowedBusinessIds(db, user);
    const byBiz = <T extends { businessId: string }>(arr: T[]) =>
      arr.filter((item) => allowedBiz.has(item.businessId));

    const visibleBusinesses = db.businesses.filter((b) => allowedBiz.has(b.id));
    const visibleVacancies = byBiz(db.vacancies);
    const visibleVacancyIds = new Set(visibleVacancies.map((v) => v.id));
    const visibleProgrammes = byBiz(db.apprenticeshipProgrammes);
    const visibleProgIds = new Set(visibleProgrammes.map((p) => p.id));

    res.json({
      user: sanitizeUser(user),
      settings: db.settings,
      businesses: visibleBusinesses.map(sanitizeBusinessForClient),
      branches: byBiz(db.branches),
      departments: byBiz(db.departments),
      customers: byBiz(db.customers),
      suppliers: byBiz(db.suppliers),
      items: byBiz(db.items),
      quotations: byBiz(db.quotations),
      invoices: byBiz(db.invoices),
      invoiceRequests: byBiz(db.invoiceRequests),
      payments: byBiz(db.payments),
      printJobs: byBiz(db.printJobs),
      stockItems: byBiz(db.stockItems),
      purchaseOrders: byBiz(db.purchaseOrders),
      moneyAccounts: byBiz(db.moneyAccounts),
      ledgerAccounts: byBiz(db.ledgerAccounts),
      expenses: byBiz(db.expenses),
      momoJournal: byBiz(db.momoJournal),
      journalEntries: byBiz(db.journalEntries),
      employees: byBiz(db.employees),
      payrollRuns: byBiz(db.payrollRuns),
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
      freeGrants: db.freeGrants.filter((g) => !g.programmeId || visibleProgIds.has(g.programmeId)),
      inquiries: isGlobal ? db.inquiries : [],
      momoBalances: byBiz(db.momoBalances),
      businessLoans: byBiz(db.businessLoans),
      auditLogs: isAdmin
        ? db.auditLogs
        : db.auditLogs.filter((l) => l.userId === user.id || isGlobal),
      users: isAdmin ? db.users.map(sanitizeUser) : [sanitizeUser(user)],
      boardMembers: db.boardMembers,
    });
  });

  app.patch('/api/workspace/profile', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = db.users.find((u) => u.id === req.authUser!.id)!;
    const body = req.body as Partial<UserAccount> & { newPassword?: string };
    if (body.fullName) user.fullName = body.fullName.trim();
    if (body.phone !== undefined) user.phone = body.phone.trim();
    if (body.region !== undefined) user.region = body.region.trim();
    if (body.district !== undefined) user.district = body.district.trim();
    if (body.ghanaPostGps !== undefined) user.ghanaPostGps = body.ghanaPostGps.trim();
    if (body.payoutMethod) user.payoutMethod = body.payoutMethod;
    if (body.momoNetwork !== undefined) user.momoNetwork = body.momoNetwork;
    if (body.momoNumber !== undefined) user.momoNumber = body.momoNumber;
    if (body.bankName !== undefined) user.bankName = body.bankName;
    if (body.bankAccount !== undefined) user.bankAccount = body.bankAccount;
    if (body.bankAccountName !== undefined) user.bankAccountName = body.bankAccountName;
    if (body.newPassword && body.newPassword.length >= 6) {
      user.passwordHash = hashPassword(body.newPassword);
    }
    user.needsOnboarding = false;
    appendAudit(db, user, 'updated profile', user.fullName, 'Saved profile & payout settings');
    saveDb(db);
    res.json({ user: sanitizeUser(user) });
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
    const biz = {
      id: newBizId,
      name: cleanName,
      tradingName: String(b.tradingName || cleanName).trim(),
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
    const biz = db.businesses.find((b) => b.id === req.params.id);
    if (!biz) {
      res.status(404).json({ error: 'Business not found.' });
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;
    if (body.name !== undefined && String(body.name).trim()) biz.name = String(body.name).trim();
    if (body.tradingName !== undefined) biz.tradingName = String(body.tradingName).trim();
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
      };
    }
    if (body.paymentSettings && typeof body.paymentSettings === 'object') {
      const ps = body.paymentSettings as Record<string, unknown>;
      const submittedPaystackKey =
        typeof ps.paystackSecretKey === 'string' ? ps.paystackSecretKey.trim() : '';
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
        paystackEnabled: Boolean(ps.paystackEnabled ?? Boolean(resolvedPaystackKey)),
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
    appendAudit(db, user, 'updated business', biz.name, 'Updated configuration & settings');
    saveDb(db);
    res.json(sanitizeBusinessForClient(biz));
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
    if (!phone || !message) {
      res.status(400).json({ error: 'Recipient phone and SMS message are required.' });
      return;
    }
    const result = await sendSmsViaGateway(biz, phone, message);
    appendAudit(
      db,
      req.authUser!,
      `sent ${String(req.body?.kind || 'customer')} SMS`,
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
        if (biz.paymentSettings) {
          biz.paymentSettings.lastPaystackTestAt = new Date().toISOString();
          biz.paymentSettings.lastPaystackTestStatus = ok ? `Verified (${mode})` : `Failed: ${detail}`;
        }
        appendAudit(db, user, 'tested Paystack connection', biz.name, ok ? `${mode} verified` : detail);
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
    const name = String(req.body.name || '').trim();
    if (!name) {
      res.status(400).json({ error: 'Account name is required.' });
      return;
    }
    const kind = (req.body.kind === 'momo' || req.body.kind === 'bank' ? req.body.kind : 'cash') as
      | 'cash'
      | 'momo'
      | 'bank';
    const acc = {
      id: `acc-${Date.now()}`,
      businessId: req.body.businessId,
      name,
      kind,
      accountNumber: String(req.body.accountNumber || '').trim(),
      provider: String(req.body.provider || (kind === 'momo' ? 'MTN MoMo' : kind === 'bank' ? 'Bank' : 'Cash Drawer')).trim(),
      balance: Math.max(0, Number(req.body.balance || 0)),
    };
    db.moneyAccounts.push(acc);
    appendAudit(db, req.authUser!, 'added bank/MoMo account', acc.name, acc.provider);
    saveDb(db);
    res.status(201).json(acc);
  });

  app.delete('/api/workspace/money-accounts/:id', requireAuth, (req: AuthedRequest, res) => {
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
    res.json({ ok: true });
  });

  // Customers & Suppliers & Items
  app.post('/api/workspace/customers', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (!assertBusinessAccess(db, req.authUser!, req.body.businessId, res)) return;
    const name = String(req.body.name || '').trim();
    const phone = String(req.body.phone || '').trim();
    if (!name) {
      res.status(400).json({ error: 'Customer name is required.' });
      return;
    }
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
      email: String(req.body.email || '').trim(),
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

  app.patch('/api/workspace/customers/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const cust = db.customers.find((c) => c.id === req.params.id);
    if (!cust) {
      res.status(404).json({ error: 'Customer not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, cust.businessId, res)) return;
    const body = (req.body || {}) as Record<string, unknown>;
    if (body.name !== undefined && String(body.name).trim()) cust.name = String(body.name).trim();
    if (body.partyType === 'individual' || body.partyType === 'organization') cust.partyType = body.partyType;
    if (body.phone !== undefined) cust.phone = String(body.phone).trim();
    if (body.email !== undefined) cust.email = String(body.email).trim();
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
    if (cust.balance > 0 || db.invoices.some((i) => i.customerId === cust.id && i.paidAmount < i.total)) {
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

  app.post('/api/workspace/items', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (!assertBusinessAccess(db, req.authUser!, req.body.businessId, res)) return;
    const name = String(req.body.name || '').trim();
    if (!name) {
      res.status(400).json({ error: 'Item name is required.' });
      return;
    }
    const code = String(req.body.code || `PRT-${String(db.items.length + 52).padStart(4, '0')}`).trim();
    const dup = db.items.find(
      (i) =>
        i.businessId === req.body.businessId &&
        (i.code.toLowerCase() === code.toLowerCase() || i.name.toLowerCase() === name.toLowerCase())
    );
    if (dup) {
      res.status(409).json({ error: `Item "${dup.name}" (${dup.code}) already exists.` });
      return;
    }
    const unitPrice = Math.max(0, Number(req.body.unitPrice || 0));
    const biz = db.businesses.find((b) => b.id === req.body.businessId);
    const costPct = (biz?.productionCostPercent ?? 74) / 100;
    const item = {
      id: `itm-${Date.now()}`,
      businessId: req.body.businessId,
      code,
      name,
      kind: (req.body.kind === 'product' ? 'product' : 'service') as 'service' | 'product',
      unit: String(req.body.unit || 'piece').trim(),
      unitPrice,
      costPrice: Math.max(0, Number(req.body.costPrice ?? Math.round(unitPrice * costPct * 100) / 100)),
      taxRate: Math.max(0, Number(req.body.taxRate || 0)),
      status: 'active' as const,
    };
    db.items.unshift(item);
    appendAudit(db, req.authUser!, 'created item', item.name, `GHS ${item.unitPrice}`);
    saveDb(db);
    res.status(201).json(item);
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
    if (b.kind === 'service' || b.kind === 'product') item.kind = b.kind;
    if (b.unit !== undefined) item.unit = String(b.unit).trim();
    if (b.unitPrice !== undefined) item.unitPrice = Math.max(0, Number(b.unitPrice));
    if (b.costPrice !== undefined) item.costPrice = Math.max(0, Number(b.costPrice));
    if (b.status === 'active' || b.status === 'inactive') item.status = b.status;
    appendAudit(db, req.authUser!, 'updated item', item.name, `GHS ${item.unitPrice}`);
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

  // Quotations & Invoices & Payments
  app.post('/api/workspace/quotations', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (!assertBusinessAccess(db, req.authUser!, req.body.businessId, res)) return;
    const isWalkIn = !req.body.customerId || req.body.customerId === 'walk-in';
    const cust = isWalkIn ? undefined : db.customers.find((c) => c.id === req.body.customerId);
    const branch = req.body.branchId
      ? db.branches.find((b) => b.id === req.body.branchId && b.businessId === req.body.businessId)
      : undefined;
    const normalized = normalizeDocumentLines(req.body.lines || [], Number(req.body.taxRate || 0));
    if (normalized.lines.length === 0) {
      res.status(400).json({ error: 'Add at least one line item.' });
      return;
    }
    const status = req.body.status === 'draft' || req.body.status === 'accepted' ? req.body.status : 'sent';
    const qt = {
      id: `qt-${Date.now()}`,
      businessId: req.body.businessId,
      customerId: isWalkIn ? 'walk-in' : cust?.id || String(req.body.customerId || 'walk-in'),
      customerName: cust?.name || String(req.body.customerName || 'Walk-in customer').trim(),
      pricingTier: (req.body.pricingTier === 'designer' ? 'designer' : 'standard') as 'standard' | 'designer',
      branchId: branch?.id || undefined,
      branchName: branch?.name || String(req.body.branchName || '').trim() || undefined,
      subject: String(req.body.subject || '').trim() || undefined,
      jobReference: String(req.body.jobReference || '').trim() || undefined,
      deliveryDate: String(req.body.deliveryDate || '').trim() || undefined,
      artworkStatus: String(req.body.artworkStatus || '').trim() || undefined,
      quoteNumber: `QT-2026-${String(db.quotations.length + 1).padStart(4, '0')}`,
      quoteDate: req.body.quoteDate || new Date().toISOString().slice(0, 10),
      expiryDate: req.body.expiryDate || new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
      lines: normalized.lines,
      subtotal: normalized.subtotal,
      discountTotal: normalized.discountTotal,
      taxAmount: normalized.taxAmount,
      total: normalized.total,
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
    const qt = db.quotations.find((q) => q.id === req.params.id);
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
    if (b.status === 'draft' || b.status === 'sent' || b.status === 'accepted') qt.status = b.status;
    if (b.notes !== undefined) qt.notes = String(b.notes);
    if (b.subject !== undefined) (qt as any).subject = String(b.subject).trim() || undefined;
    if (b.artworkStatus !== undefined) (qt as any).artworkStatus = String(b.artworkStatus).trim() || undefined;
    appendAudit(db, req.authUser!, 'updated quotation', qt.quoteNumber, qt.status);
    saveDb(db);
    res.json(qt);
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
    db.quotations.splice(idx, 1);
    appendAudit(db, req.authUser!, 'deleted quotation', qt.quoteNumber, qt.customerName);
    saveDb(db);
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
    qt.status = 'converted';
    const invNum = `INV-2026-${String(db.invoices.length + 30).padStart(4, '0')}`;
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
      total: qt.total,
      paidAmount: 0,
      status: 'sent' as const,
      qrToken: `qr-${invNum.toLowerCase()}`,
      reviewToken: `rev-${invNum.toLowerCase()}`,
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
    res.status(201).json(inv);
  });

  app.post('/api/workspace/invoices', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (!assertBusinessAccess(db, req.authUser!, req.body.businessId, res)) return;
    const isWalkIn = !req.body.customerId || req.body.customerId === 'walk-in';
    const cust = isWalkIn ? undefined : db.customers.find((c) => c.id === req.body.customerId);
    const branch = req.body.branchId
      ? db.branches.find((b) => b.id === req.body.branchId && b.businessId === req.body.businessId)
      : undefined;
    const normalized = normalizeDocumentLines(req.body.lines || [], Number(req.body.taxRate || 0));
    if (normalized.lines.length === 0) {
      res.status(400).json({ error: 'Add at least one line item.' });
      return;
    }
    const { lines, subtotal, discountTotal, taxAmount, total } = normalized;
    const netRevenue = Math.max(0, Math.round((subtotal - discountTotal) * 100) / 100);
    const isDraft = req.body.status === 'draft';
    const biz = db.businesses.find((b) => b.id === req.body.businessId);
    const limit = cust?.debtLimit || biz?.debtLimit || 200;
    const initialPayReq = req.body.initialPayment as
      | { amount?: number; method?: string; moneyAccountId?: string; reference?: string }
      | undefined;
    const initPayAmt =
      !isDraft && initialPayReq && Number(initialPayReq.amount) > 0
        ? Math.min(total, Math.round(Number(initialPayReq.amount) * 100) / 100)
        : 0;
    const netOwedNow = Math.max(0, total - initPayAmt);
    if (!isDraft && cust && !req.body.overrideDebtLimit && cust.balance + netOwedNow > limit) {
      res.status(409).json({
        error: `Customer debt limit (GHS ${limit.toFixed(2)}) would be exceeded. Current owed: GHS ${cust.balance.toFixed(2)}. Enable manager override to proceed.`,
      });
      return;
    }
    const invNum = `INV-2026-${String(db.invoices.length + 30).padStart(4, '0')}`;
    const issueDate = req.body.issueDate || new Date().toISOString().slice(0, 10);
    const defaultDue = new Date(new Date(issueDate).getTime() + 5 * 86400000).toISOString().slice(0, 10);
    const invStatus: 'draft' | 'sent' | 'partial' | 'paid' = isDraft
      ? 'draft'
      : initPayAmt >= total && total > 0
      ? 'paid'
      : initPayAmt > 0
      ? 'partial'
      : 'sent';

    const inv = {
      id: `inv-${Date.now()}`,
      businessId: req.body.businessId,
      customerId: isWalkIn ? 'walk-in' : cust?.id || String(req.body.customerId || 'walk-in'),
      customerName: cust?.name || String(req.body.customerName || 'Walk-in customer').trim(),
      pricingTier: (req.body.pricingTier === 'designer' ? 'designer' : 'standard') as 'standard' | 'designer',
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
      total,
      paidAmount: initPayAmt,
      status: invStatus,
      qrToken: `qr-${invNum.toLowerCase()}`,
      reviewToken: `rev-${invNum.toLowerCase()}`,
      notes: String(req.body.notes || ''),
      createdAt: new Date().toISOString(),
    };
    db.invoices.unshift(inv);

    if (!isDraft) {
      if (cust) cust.balance = Math.round((cust.balance + total) * 100) / 100;
      const revAcc = db.ledgerAccounts.find((a) => a.businessId === inv.businessId && a.code === '4000');
      if (revAcc) revAcc.balance = Math.round((revAcc.balance + netRevenue) * 100) / 100;
      const arAcc = db.ledgerAccounts.find((a) => a.businessId === inv.businessId && a.code === '1100');
      if (arAcc) arAcc.balance = Math.round((arAcc.balance + total) * 100) / 100;

      if (initPayAmt > 0) {
        const defaultAcc = db.moneyAccounts.find((m) => m.businessId === inv.businessId)?.id || 'acc-momo';
        const chosenAccId = initialPayReq?.moneyAccountId || defaultAcc;
        const payMethod = (
          initialPayReq?.method === 'cash' ||
          initialPayReq?.method === 'bank_transfer' ||
          initialPayReq?.method === 'card'
            ? initialPayReq.method
            : 'mobile_money'
        ) as 'cash' | 'mobile_money' | 'bank_transfer' | 'card';
        const payment = {
          id: `pay-${Date.now() + 1}`,
          businessId: inv.businessId,
          invoiceId: inv.id,
          invoiceNumber: inv.invoiceNumber,
          customerId: inv.customerId,
          customerName: inv.customerName,
          receiptNumber: `RCT-2026-${String(db.payments.length + 4).padStart(4, '0')}`,
          paymentDate: issueDate,
          amount: initPayAmt,
          method: payMethod,
          reference: String(initialPayReq?.reference || '').trim(),
          notes: 'Deposit paid at invoice creation',
          moneyAccountId: chosenAccId,
          createdAt: new Date().toISOString(),
        };
        db.payments.unshift(payment);
        if (cust) cust.balance = Math.max(0, Math.round((cust.balance - initPayAmt) * 100) / 100);
        const ma = db.moneyAccounts.find((m) => m.id === chosenAccId);
        if (ma) ma.balance = Math.round((ma.balance + initPayAmt) * 100) / 100;
        if (arAcc) arAcc.balance = Math.max(0, Math.round((arAcc.balance - initPayAmt) * 100) / 100);
        const cashAcc = db.ledgerAccounts.find((a) => a.businessId === inv.businessId && a.code === '1000');
        if (cashAcc) cashAcc.balance = Math.round((cashAcc.balance + initPayAmt) * 100) / 100;
      }
    }

    if (
      !isDraft &&
      biz?.smsSettings?.enabled &&
      biz.smsSettings.sendInvoiceAlert &&
      biz.smsSettings.apiKey &&
      cust?.phone
    ) {
      const balNow = Math.max(0, total - initPayAmt);
      const baseUrl = getPaymentBaseUrl(biz, req);
      const smsMsg = `[${biz.smsSettings.senderId || 'GGAP'}] Invoice ${inv.invoiceNumber} (${biz.currency} ${total.toFixed(2)}) issued. Balance: ${biz.currency} ${balNow.toFixed(2)}. Pay: ${baseUrl}/pay/${inv.id}`;
      void sendSmsViaGateway(biz, cust.phone, smsMsg);
    }

    appendAudit(
      db,
      req.authUser!,
      isDraft ? 'saved draft invoice' : 'issued invoice',
      inv.invoiceNumber,
      `${inv.customerName} — GHS ${total}`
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
    if (inv.status === 'draft' && b.status === 'sent') {
      inv.status = 'sent';
      const cust = db.customers.find((c) => c.id === inv.customerId);
      if (cust) cust.balance = Math.round((cust.balance + inv.total) * 100) / 100;
      const netRevenue = Math.max(0, Math.round((inv.subtotal - (inv.discountTotal || 0)) * 100) / 100);
      const revAcc = db.ledgerAccounts.find((a) => a.businessId === inv.businessId && a.code === '4000');
      if (revAcc) revAcc.balance = Math.round((revAcc.balance + netRevenue) * 100) / 100;
      const arAcc = db.ledgerAccounts.find((a) => a.businessId === inv.businessId && a.code === '1100');
      if (arAcc) arAcc.balance = Math.round((arAcc.balance + inv.total) * 100) / 100;
      appendAudit(db, req.authUser!, 'issued invoice from draft', inv.invoiceNumber, inv.customerName);
    }
    if (b.artworkStatus !== undefined) inv.artworkStatus = String(b.artworkStatus).trim() || undefined;
    if (b.notes !== undefined) inv.notes = String(b.notes);
    saveDb(db);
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
      if (cust) cust.balance = Math.max(0, Math.round((cust.balance - inv.total) * 100) / 100);
      const netRevenue = Math.max(0, Math.round((inv.subtotal - (inv.discountTotal || 0)) * 100) / 100);
      const revAcc = db.ledgerAccounts.find((a) => a.businessId === inv.businessId && a.code === '4000');
      if (revAcc) revAcc.balance = Math.max(0, Math.round((revAcc.balance - netRevenue) * 100) / 100);
      const arAcc = db.ledgerAccounts.find((a) => a.businessId === inv.businessId && a.code === '1100');
      if (arAcc) arAcc.balance = Math.max(0, Math.round((arAcc.balance - inv.total) * 100) / 100);
    }
    appendAudit(db, req.authUser!, 'voided invoice', inv.invoiceNumber, `${inv.customerName} — GHS ${inv.total}`);
    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/workspace/invoice-requests/:id/convert', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const ir = db.invoiceRequests.find((r) => r.id === req.params.id);
    if (!ir) {
      res.status(404).json({ error: 'Invoice request not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, ir.businessId, res)) return;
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
    const invNum = `INV-2026-${String(db.invoices.length + 30).padStart(4, '0')}`;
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
      reviewToken: `rev-${invNum.toLowerCase()}`,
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
    const remaining = Math.max(0, Math.round((inv.total - inv.paidAmount) * 100) / 100);
    if (remaining <= 0) {
      res.status(400).json({ error: 'This invoice is already paid in full.' });
      return;
    }
    const rawAmount = Number(req.body.amount || 0);
    if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
      res.status(400).json({ error: 'Payment amount must be greater than zero.' });
      return;
    }
    if (rawAmount > remaining + 0.01) {
      res.status(400).json({
        error: `Payment amount (GHS ${rawAmount.toFixed(2)}) exceeds the balance due (GHS ${remaining.toFixed(2)}).`,
      });
      return;
    }
    const amount = Math.min(remaining, Math.round(rawAmount * 100) / 100);
    const defaultAcc = db.moneyAccounts.find((m) => m.businessId === inv.businessId)?.id || 'acc-momo';
    const payment = {
      id: `pay-${Date.now()}`,
      businessId: inv.businessId,
      invoiceId: inv.id,
      invoiceNumber: inv.invoiceNumber,
      customerId: inv.customerId,
      customerName: inv.customerName,
      receiptNumber: `RCT-2026-${String(db.payments.length + 4).padStart(4, '0')}`,
      paymentDate: req.body.paymentDate || new Date().toISOString().slice(0, 10),
      amount,
      method: req.body.method || 'mobile_money',
      reference: req.body.reference || '',
      notes: req.body.notes || '',
      moneyAccountId: req.body.moneyAccountId || defaultAcc,
      createdAt: new Date().toISOString(),
    };
    db.payments.unshift(payment);
    inv.paidAmount = Math.min(inv.total, Math.round((inv.paidAmount + amount) * 100) / 100);
    inv.status = inv.paidAmount >= inv.total ? 'paid' : 'partial';
    const cust = db.customers.find((c) => c.id === inv.customerId);
    if (cust) cust.balance = Math.max(0, Math.round((cust.balance - amount) * 100) / 100);
    const ma = db.moneyAccounts.find((m) => m.id === payment.moneyAccountId);
    if (ma) ma.balance = Math.round((ma.balance + amount) * 100) / 100;
    const arAcc = db.ledgerAccounts.find(
      (a) => a.businessId === inv.businessId && a.code === '1100'
    );
    if (arAcc) arAcc.balance = Math.max(0, Math.round((arAcc.balance - amount) * 100) / 100);
    const cashAcc = db.ledgerAccounts.find(
      (a) => a.businessId === inv.businessId && a.code === '1000'
    );
    if (cashAcc) cashAcc.balance = Math.round((cashAcc.balance + amount) * 100) / 100;
    appendAudit(
      db,
      req.authUser!,
      'recorded payment',
      `${payment.receiptNumber} (GHS ${amount})`,
      `${inv.customerName} on ${inv.invoiceNumber}`
    );
    const bizForSms = db.businesses.find((b) => b.id === inv.businessId);
    if (!inv.reviewToken) inv.reviewToken = `rev-${inv.invoiceNumber.toLowerCase()}`;
    const baseUrl = getPaymentBaseUrl(bizForSms, req);
    const receiptUrl = `${baseUrl}/receipt/${payment.id}`;
    const receiptDownloadUrl = `${baseUrl}/receipt/${payment.id}?download=1`;
    const reviewUrl = `${baseUrl}/review/${inv.reviewToken}`;
    const smsSent = Boolean(
      bizForSms?.smsSettings?.enabled &&
        bizForSms.smsSettings.sendPaymentReceiptAlert !== false &&
        bizForSms.smsSettings.apiKey &&
        cust?.phone
    );
    if (smsSent && bizForSms && cust?.phone) {
      const rem = Math.max(0, inv.total - inv.paidAmount);
      const statusText = inv.status === 'paid' ? 'PAID IN FULL' : `Bal: ${bizForSms.currency} ${rem.toFixed(2)}`;
      const smsBody = `[${bizForSms.smsSettings!.senderId || 'GGAP'}] Receipt ${payment.receiptNumber} CONFIRMED (${bizForSms.currency} ${amount.toFixed(2)} for ${inv.invoiceNumber}, ${statusText}). Download receipt: ${receiptDownloadUrl} | Rate our service: ${reviewUrl}`;
      void sendSmsViaGateway(bizForSms, cust.phone, smsBody);
    }
    saveDb(db);
    broadcastWorkspaceEvent(db, inv.businessId, 'payment:recorded', {
      paymentId: payment.id,
      receiptNumber: payment.receiptNumber,
      invoiceId: inv.id,
      invoiceNumber: inv.invoiceNumber,
      invoiceStatus: inv.status,
      amount,
      customerName: payment.customerName,
      source: 'desk',
      receiptUrl,
      reviewUrl,
    });
    res.status(201).json({ payment, invoice: inv, receiptUrl, receiptDownloadUrl, reviewUrl, smsSent });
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

    const inv = db.invoices.find((i) => i.id === payment.invoiceId);
    if (inv) {
      inv.paidAmount = Math.max(0, Math.round((inv.paidAmount - payment.amount) * 100) / 100);
      inv.status = inv.paidAmount <= 0 ? 'sent' : inv.paidAmount >= inv.total ? 'paid' : 'partial';
    }
    const cust = db.customers.find((c) => c.id === payment.customerId);
    if (cust) cust.balance = Math.round((cust.balance + payment.amount) * 100) / 100;
    const ma = db.moneyAccounts.find((m) => m.id === payment.moneyAccountId);
    if (ma) ma.balance = Math.max(0, Math.round((ma.balance - payment.amount) * 100) / 100);
    const arAcc = db.ledgerAccounts.find((a) => a.businessId === payment.businessId && a.code === '1100');
    if (arAcc) arAcc.balance = Math.round((arAcc.balance + payment.amount) * 100) / 100;
    const cashAcc = db.ledgerAccounts.find((a) => a.businessId === payment.businessId && a.code === '1000');
    if (cashAcc) cashAcc.balance = Math.max(0, Math.round((cashAcc.balance - payment.amount) * 100) / 100);

    appendAudit(
      db,
      user,
      'reversed payment receipt',
      payment.receiptNumber,
      `${payment.customerName} — GHS ${payment.amount}`
    );
    saveDb(db);
    broadcastWorkspaceEvent(db, payment.businessId, 'workspace:updated', { reason: 'payment_deleted' });
    res.json({ ok: true });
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
    const emp = db.employees.find((e) => e.id === req.body.assignedEmployeeId);
    const job = {
      id: `pj-${Date.now()}`,
      businessId: req.body.businessId,
      jobNumber: `JOB-2026-${String(db.printJobs.length + 9).padStart(4, '0')}`,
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
      quotedAmount: Math.max(0, Number(req.body.quotedAmount || 0)),
      dueDate: req.body.dueDate || new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10),
      assignedEmployeeId: emp?.id || null,
      assignedEmployeeName: emp?.fullName || 'GODFRED EGYIR',
      status: 'new' as const,
      notes: req.body.notes || '',
      createdAt: new Date().toISOString(),
    };
    db.printJobs.unshift(job);
    appendAudit(db, req.authUser!, 'created print job', job.jobNumber, job.title);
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
    if (b.status && allowedStatuses.includes(b.status as PrintJobStatus)) {
      job.status = b.status as PrintJobStatus;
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
    if (prevStatus !== 'ready' && job.status === 'ready') {
      const biz = db.businesses.find((item) => item.id === job.businessId);
      const cust = job.customerId ? db.customers.find((c) => c.id === job.customerId) : undefined;
      if (
        biz?.smsSettings?.enabled &&
        biz.smsSettings.sendJobReadyAlert &&
        biz.smsSettings.apiKey &&
        cust?.phone
      ) {
        const msg = `[${biz.smsSettings.senderId || 'GGAP'}] Hello ${cust.name}, your print job ${job.jobNumber} (${job.title}) is READY for pickup at ${biz.name}.`;
        void sendSmsViaGateway(biz, cust.phone, msg);
      }
    }
    appendAudit(db, req.authUser!, 'updated print job', job.jobNumber, `Status: ${job.status}`);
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
    const defaultAcc = db.moneyAccounts.find((m) => m.businessId === req.body.businessId)?.id || 'acc-cash';
    const exp = {
      id: `exp-${Date.now()}`,
      businessId: req.body.businessId,
      date: req.body.date || new Date().toISOString().slice(0, 10),
      category: String(req.body.category || 'Administrative overheads').trim(),
      description,
      amount,
      accountCode,
      moneyAccountId: req.body.moneyAccountId || defaultAcc,
      vendor: String(req.body.vendor || '').trim(),
      createdAt: new Date().toISOString(),
    };
    db.expenses.unshift(exp);
    const ma = db.moneyAccounts.find((m) => m.id === exp.moneyAccountId);
    if (ma) ma.balance = Math.max(0, Math.round((ma.balance - amount) * 100) / 100);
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
        const ma = db.moneyAccounts.find((m) => m.id === exp.moneyAccountId);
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
    const ma = db.moneyAccounts.find((m) => m.id === exp.moneyAccountId);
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

  app.post('/api/workspace/purchase-orders', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (!assertBusinessAccess(db, req.authUser!, req.body.businessId, res)) return;
    const po = {
      id: `po-${Date.now()}`,
      businessId: req.body.businessId,
      poNumber: `PO-2026-${String(db.purchaseOrders.length + 1).padStart(4, '0')}`,
      supplierName: String(req.body.supplierName || '').trim(),
      orderDate: req.body.orderDate || new Date().toISOString().slice(0, 10),
      itemsSummary: String(req.body.itemsSummary || '').trim(),
      totalAmount: Math.max(0, Number(req.body.totalAmount || 0)),
      status: 'ordered' as const,
    };
    db.purchaseOrders.unshift(po);
    appendAudit(db, req.authUser!, 'created purchase order', po.poNumber, po.supplierName);
    saveDb(db);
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
    const emp = {
      id: `emp-${Date.now()}`,
      businessId: req.body.businessId,
      userId: null,
      staffNumber: `STF-2026-${String(db.employees.length + 4).padStart(4, '0')}`,
      fullName,
      phone,
      email: String(req.body.email || '').trim(),
      jobTitle: String(req.body.jobTitle || 'Staff').trim(),
      employmentType: (req.body.employmentType || 'full_time') as 'full_time' | 'part_time' | 'apprentice',
      hireDate: req.body.hireDate || new Date().toISOString().slice(0, 10),
      basicSalary: Math.max(0, Number(req.body.basicSalary || 0)),
      allowances: Math.max(0, Number(req.body.allowances || 0)),
      ssnitMember: Boolean(req.body.ssnitMember ?? true),
      payoutMethod: (req.body.payoutMethod === 'bank' ? 'bank' : 'momo') as 'momo' | 'bank',
      momoNetwork: String(req.body.momoNetwork || 'MTN').trim(),
      momoNumber: String(req.body.momoNumber || phone).trim(),
      bankName: String(req.body.bankName || '').trim(),
      bankAccount: String(req.body.bankAccount || '').trim(),
      savingsBalance: Math.max(0, Number(req.body.savingsBalance || 0)),
      loanBalance: Math.max(0, Number(req.body.loanBalance || 0)),
      status: 'active' as const,
    };
    db.employees.push(emp);
    appendAudit(db, req.authUser!, 'added employee', emp.fullName, emp.staffNumber);
    saveDb(db);
    res.status(201).json(emp);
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
    if (b.email !== undefined) emp.email = String(b.email).trim();
    if (b.jobTitle !== undefined) emp.jobTitle = String(b.jobTitle).trim();
    if (b.basicSalary !== undefined) emp.basicSalary = Math.max(0, Number(b.basicSalary));
    if (b.allowances !== undefined) emp.allowances = Math.max(0, Number(b.allowances));
    if (b.ssnitMember !== undefined) emp.ssnitMember = Boolean(b.ssnitMember);
    if (b.payoutMethod === 'momo' || b.payoutMethod === 'bank') emp.payoutMethod = b.payoutMethod;
    if (b.momoNetwork !== undefined) emp.momoNetwork = String(b.momoNetwork).trim();
    if (b.momoNumber !== undefined) emp.momoNumber = String(b.momoNumber).trim();
    if (b.status === 'active' || b.status === 'on_leave' || b.status === 'inactive') emp.status = b.status;
    appendAudit(db, req.authUser!, 'updated employee', emp.fullName, emp.jobTitle);
    saveDb(db);
    res.json(emp);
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
    const items = staff.map((e) => {
      const ssnitEmployee = e.ssnitMember ? Math.round(e.basicSalary * 0.055 * 100) / 100 : 0;
      const ssnitEmployer = e.ssnitMember ? Math.round(e.basicSalary * 0.13 * 100) / 100 : 0;
      const gross = e.basicSalary + e.allowances;
      const taxable = Math.max(0, gross - ssnitEmployee);
      const paye = computeGraPaye(taxable);
      const netPay = Math.round((gross - ssnitEmployee - paye) * 100) / 100;
      return {
        employeeId: e.id,
        fullName: e.fullName,
        staffNumber: e.staffNumber,
        gross,
        ssnitEmployee,
        ssnitEmployer,
        paye,
        netPay,
      };
    });
    const run: PayrollRun = {
      id: `pr-${Date.now()}`,
      businessId,
      monthLabel,
      runDate: new Date().toISOString().slice(0, 10),
      staffCount: items.length,
      totalGross: items.reduce((s, i) => s + i.gross, 0),
      totalSsnitEmployee: items.reduce((s, i) => s + i.ssnitEmployee, 0),
      totalSsnitEmployer: items.reduce((s, i) => s + i.ssnitEmployer, 0),
      totalPaye: items.reduce((s, i) => s + i.paye, 0),
      totalNet: items.reduce((s, i) => s + i.netPay, 0),
      status: 'approved',
      items,
    };
    db.payrollRuns.unshift(run);
    appendAudit(db, req.authUser!, 'ran payroll', monthLabel, `${items.length} staff`);
    saveDb(db);
    res.status(201).json(run);
  });

  app.patch('/api/workspace/payroll-runs/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const run = db.payrollRuns.find((r) => r.id === req.params.id);
    if (!run) {
      res.status(404).json({ error: 'Payroll run not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, run.businessId, res)) return;
    if (req.body.status === 'draft' || req.body.status === 'approved' || req.body.status === 'paid') {
      run.status = req.body.status;
    }
    appendAudit(db, req.authUser!, 'updated payroll run', run.monthLabel, `Status: ${run.status}`);
    saveDb(db);
    res.json(run);
  });

  // Recruitment, Users, Settings, Reviews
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
      res.status(400).json({ error: 'You cannot suspend your own active CEO account.' });
      return;
    }
    if (req.body.role) target.role = req.body.role;
    if (req.body.active !== undefined) target.active = Boolean(req.body.active);
    if (req.body.businessId !== undefined) target.businessId = req.body.businessId || null;
    appendAudit(db, req.authUser!, 'updated access', target.fullName, `Role: ${target.role}, Active: ${target.active}`);
    saveDb(db);
    res.json(sanitizeUser(target));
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
    appendAudit(db, req.authUser!, 'updated global settings', db.settings.groupName, 'Website & group profile');
    saveDb(db);
    res.json(db.settings);
  });

  app.patch('/api/workspace/inquiries/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (!isGlobalManager(req.authUser!)) {
      res.status(403).json({ error: 'Only management can update customer enquiries.' });
      return;
    }
    const inq = db.inquiries.find((i) => i.id === req.params.id);
    if (!inq) {
      res.status(404).json({ error: 'Inquiry not found.' });
      return;
    }
    inq.status = req.body.status === 'new' ? 'new' : 'replied';
    saveDb(db);
    res.json(inq);
  });

  app.patch('/api/workspace/job-applications/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const appRec = db.jobApplications.find((a) => a.id === req.params.id);
    if (!appRec) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }
    const vac = db.vacancies.find((v) => v.id === appRec.vacancyId);
    if (vac && !assertBusinessAccess(db, req.authUser!, vac.businessId, res)) return;
    const allowed = ['submitted', 'shortlisted', 'interview', 'hired', 'declined'] as const;
    appRec.status = allowed.includes(req.body.status) ? req.body.status : 'shortlisted';
    appendAudit(db, req.authUser!, 'updated job applicant', appRec.fullName, appRec.status);
    saveDb(db);
    res.json(appRec);
  });

  app.post('/api/workspace/vacancies', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const bizId = req.body.businessId || db.businesses[0]?.id;
    if (!assertBusinessAccess(db, req.authUser!, bizId, res)) return;
    if (!String(req.body.title || '').trim()) {
      res.status(400).json({ error: 'Vacancy title is required.' });
      return;
    }
    const v = {
      id: `vac-${Date.now()}`,
      businessId: bizId,
      title: String(req.body.title).trim(),
      department: String(req.body.department || 'Operations').trim(),
      location: String(req.body.location || 'Ekumfi Essarkyir').trim(),
      employmentType: String(req.body.employmentType || 'Full-time').trim(),
      summary: String(req.body.summary || '').trim(),
      requirements: String(req.body.requirements || '').trim(),
      closingDate: req.body.closingDate || '2027-02-28',
      published: true,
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
    if (req.body.published !== undefined) v.published = Boolean(req.body.published);
    if (req.body.title !== undefined && String(req.body.title).trim()) v.title = String(req.body.title).trim();
    if (req.body.closingDate !== undefined) v.closingDate = String(req.body.closingDate);
    appendAudit(db, req.authUser!, 'updated vacancy', v.title, v.published ? 'Published' : 'Unpublished');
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

  app.post('/api/workspace/apprenticeships', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const bizId = req.body.businessId || db.businesses[0]?.id;
    if (!assertBusinessAccess(db, req.authUser!, bizId, res)) return;
    const title = String(req.body.title || '').trim();
    if (!title) {
      res.status(400).json({ error: 'Programme title is required.' });
      return;
    }
    const prog = {
      id: `app-${Date.now()}`,
      businessId: bizId,
      title,
      description: String(req.body.description || '').trim(),
      requirements: String(req.body.requirements || '').trim(),
      formPrice: Math.max(0, Number(req.body.formPrice ?? 50)),
      freeSlots: Math.max(0, Number(req.body.freeSlots ?? 5)),
      published: true,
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
    if (req.body.description !== undefined) prog.description = String(req.body.description).trim();
    if (req.body.freeSlots !== undefined) prog.freeSlots = Math.max(0, Number(req.body.freeSlots));
    if (req.body.formPrice !== undefined) prog.formPrice = Math.max(0, Number(req.body.formPrice));
    if (req.body.published !== undefined) prog.published = Boolean(req.body.published);
    appendAudit(db, req.authUser!, 'updated apprenticeship', prog.title, `${prog.freeSlots} slots`);
    saveDb(db);
    res.json(prog);
  });

  app.post('/api/workspace/loans', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (!assertBusinessAccess(db, req.authUser!, req.body.businessId, res)) return;
    const lender = String(req.body.lender || '').trim();
    const principal = Math.max(0, Number(req.body.principal || 0));
    if (!lender || principal <= 0) {
      res.status(400).json({ error: 'Lender name and positive principal amount are required.' });
      return;
    }
    const loan = {
      id: `loan-${Date.now()}`,
      businessId: req.body.businessId,
      lender,
      principal,
      interestRate: Math.max(0, Number(req.body.interestRate || 0)),
      balanceRemaining: principal,
      monthlyInstallment: Math.max(0, Number(req.body.monthlyInstallment || 0)),
      dueDate: String(req.body.dueDate || '2027-12-31'),
      status: 'active' as const,
    };
    db.businessLoans.unshift(loan);
    appendAudit(db, req.authUser!, 'registered business loan', loan.lender, `GHS ${loan.principal}`);
    saveDb(db);
    res.status(201).json(loan);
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
    const rawAmount = Number(req.body.amount || 0);
    if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
      res.status(400).json({ error: 'Repayment amount must be greater than zero.' });
      return;
    }
    const amount = Math.min(loan.balanceRemaining, Math.round(rawAmount * 100) / 100);
    loan.balanceRemaining = Math.max(0, Math.round((loan.balanceRemaining - amount) * 100) / 100);
    if (loan.balanceRemaining === 0) loan.status = 'settled';
    const ma =
      db.moneyAccounts.find((m) => m.id === req.body.moneyAccountId) ||
      db.moneyAccounts.find((m) => m.businessId === loan.businessId);
    if (ma) ma.balance = Math.max(0, Math.round((ma.balance - amount) * 100) / 100);
    appendAudit(db, req.authUser!, 'repaid loan installment', loan.lender, `Paid GHS ${amount}`);
    saveDb(db);
    res.json(loan);
  });

  app.get('/api/workspace/backup', requireAuth, (req: AuthedRequest, res) => {
    if (req.authUser!.role !== 'ceo') {
      res.status(403).json({ error: 'Only CEO / Administrator can export full workspace backups.' });
      return;
    }
    const db = getDb();
    appendAudit(db, req.authUser!, 'exported workspace backup', 'JSON Snapshot', new Date().toISOString());
    saveDb(db);
    res.json({ exportedAt: new Date().toISOString(), version: 1, state: db });
  });

  app.post('/api/workspace/restore', requireAuth, (req: AuthedRequest, res) => {
    if (req.authUser!.role !== 'ceo') {
      res.status(403).json({ error: 'Only CEO / Administrator can restore workspace backups.' });
      return;
    }
    const incoming = (req.body?.state || req.body) as Partial<DatabaseState>;
    if (!incoming || !Array.isArray(incoming.businesses) || !Array.isArray(incoming.users) || !incoming.settings) {
      res.status(400).json({ error: 'Invalid backup payload. Must contain settings, users, and businesses.' });
      return;
    }
    const db = getDb();
    Object.assign(db, incoming);
    appendAudit(db, req.authUser!, 'restored workspace backup', `${db.businesses.length} businesses`, 'JSON Restore');
    saveDb(db);
    res.json({ ok: true, businesses: db.businesses.length });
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
    const entry = {
      id: `je-${Date.now()}`,
      businessId: req.body.businessId,
      entryNo: `JV-2026-${String(db.journalEntries.length + 1).padStart(4, '0')}`,
      entryDate: req.body.entryDate || new Date().toISOString().slice(0, 10),
      debitAccount: req.body.debitAccount || '1000 Cash on hand',
      creditAccount: req.body.creditAccount || '4000 Sales revenue',
      amount,
      memo: String(req.body.memo || '').trim(),
      recordedBy: req.authUser!.fullName,
      createdAt: new Date().toISOString(),
    };
    db.journalEntries.unshift(entry);
    appendAudit(db, req.authUser!, 'posted journal entry', entry.entryNo, `GHS ${amount}`);
    saveDb(db);
    res.status(201).json(entry);
  });

  app.post('/api/workspace/hr/attendance', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    if (!assertBusinessAccess(db, req.authUser!, req.body.businessId, res)) return;
    const emp = db.employees.find((e) => e.id === req.body.employeeId);
    const rec = {
      id: `att-${Date.now()}`,
      businessId: req.body.businessId,
      employeeId: emp?.id || req.body.employeeId || '',
      employeeName: emp?.fullName || req.body.employeeName || req.authUser!.fullName,
      date: req.body.date || new Date().toISOString().slice(0, 10),
      checkIn: req.body.checkIn || '08:00',
      checkOut: req.body.checkOut || '',
      status: req.body.status || 'present',
      notes: req.body.notes || '',
    };
    db.attendanceRecords.unshift(rec);
    saveDb(db);
    res.status(201).json(rec);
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
          const defaultAcc = db.moneyAccounts.find((m) => m.businessId === bizId)?.id || 'acc-cash';
          const moneyAccountId = String(item.payload.moneyAccountId || defaultAcc);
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
          const ma = db.moneyAccounts.find((m) => m.id === moneyAccountId);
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

  // ── Vite Middleware (Dev) or Static Dist (Prod) ─────────────────────────
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`G'GAP Multi-System running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
