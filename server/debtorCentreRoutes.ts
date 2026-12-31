import crypto from 'node:crypto';
import type { Express, NextFunction, Request, Response } from 'express';
import type { DatabaseState } from './store.ts';
import type {
  Business,
  DebtorArrangementStatus,
  DebtorClassificationProfile,
  DebtorCommChannel,
  DebtorCommunicationLog,
  DebtorCustomerPartyType,
  DebtorFollowUpStatus,
  DebtorGroupConfig,
  DebtorReminderSettings,
  UserAccount,
} from '../src/types/ggap.ts';
import {
  DEBTOR_AGEING_BUCKETS,
  DEFAULT_DEBTOR_REMINDER_SETTINGS,
  buildDebtorRecordsForBusiness,
  findUnresolvedPlaceholders,
  renderDebtorMessageTemplate,
  resolveDebtorGroupsForBusiness,
  resolveDebtorReportRange,
  type DebtorReportPeriod,
} from '../src/lib/debtorClassification.ts';
import { getInvoiceCollectibleBalance } from '../src/lib/writtenOffDebt.ts';
import { getInvoicePrintJobGate } from '../src/lib/invoiceJobGate.ts';

type AuthedRequest = Request & { authUser?: UserAccount };

interface Deps {
  requireAuth: (req: AuthedRequest, res: Response, next: NextFunction) => void;
  assertBusinessAccess: (db: DatabaseState, user: UserAccount, businessId: string, res: Response) => boolean;
  getDb: () => DatabaseState;
  saveDb: (db: DatabaseState) => void;
  appendAudit: (
    db: DatabaseState,
    user: UserAccount,
    action: string,
    entity: string,
    detail: string
  ) => void;
  sendSmsViaGateway: (
    biz: Business,
    recipientRaw: string,
    message: string
  ) => Promise<{
    ok: boolean;
    provider: string;
    senderId: string;
    recipient: string;
    messageId?: string;
    detail: string;
  }>;
  sendWhatsappViaCloudApi: (
    biz: Business,
    recipientRaw: string,
    message: string
  ) => Promise<{
    ok: boolean;
    provider: string;
    recipient: string;
    messageId?: string;
    detail: string;
  }>;
}

const round2 = (n: number) => Math.round((Number.isFinite(Number(n)) ? Number(n) : 0) * 100) / 100;

const DEBTOR_ADMIN_ROLES = new Set(['ceo', 'business_manager', 'accountant', 'account_officer']);

function isDebtorAdmin(user?: UserAccount): boolean {
  return Boolean(user && DEBTOR_ADMIN_ROLES.has(user.role));
}

function isGlobalAdmin(user?: UserAccount): boolean {
  return Boolean(user && (user.role === 'ceo' || !user.businessId));
}

function ensureArrays(db: DatabaseState) {
  if (!Array.isArray(db.debtorGroups)) db.debtorGroups = [];
  if (!Array.isArray(db.debtorProfiles)) db.debtorProfiles = [];
  if (!Array.isArray(db.debtorCommLogs)) db.debtorCommLogs = [];
  if (!Array.isArray(db.debtorReminderSettings)) db.debtorReminderSettings = [];
}

function getBizSettings(db: DatabaseState, businessId: string): DebtorReminderSettings {
  const existing = (db.debtorReminderSettings || []).find((s) => s.businessId === businessId);
  return existing || DEFAULT_DEBTOR_REMINDER_SETTINGS(businessId);
}

function makeDedupeKey(businessId: string, customerId: string, channel: string, message: string): string {
  const normMsg = message.trim().toLowerCase().replace(/\s+/g, ' ');
  return crypto
    .createHash('sha256')
    .update(`${businessId}|${customerId}|${channel}|${normMsg}`)
    .digest('hex')
    .slice(0, 24);
}

function normalizeGroupKey(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40) || `group_${Date.now()}`;
}

export function registerDebtorCentreRoutes(app: Express, deps: Deps) {
  const { requireAuth, assertBusinessAccess, getDb, saveDb, appendAudit, sendSmsViaGateway, sendWhatsappViaCloudApi } = deps;

  // Overview: groups, computed live debtor records (from existing customers/invoices/payments), ageing summary, comm logs, settings
  app.get('/api/debtor-centre/overview', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    ensureArrays(db);
    const bizId = String(req.query.businessId || '').trim();
    if (!bizId) {
      res.status(400).json({ error: 'businessId query parameter is required.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, bizId, res)) return;
    const biz = db.businesses.find((b) => b.id === bizId)!;
    const groups = resolveDebtorGroupsForBusiness(biz, db.debtorGroups || []);
    const settings = getBizSettings(db, bizId);
    const records = buildDebtorRecordsForBusiness({
      business: biz,
      customers: db.customers || [],
      invoices: db.invoices || [],
      payments: db.payments || [],
      printJobs: db.printJobs || [],
      groups,
      profiles: db.debtorProfiles || [],
      commLogs: db.debtorCommLogs || [],
      settings,
    });

    const groupSummary = groups.map((g) => {
      const members = records.filter((r) => r.groupKey === g.key);
      return {
        key: g.key,
        name: g.name,
        count: members.length,
        totalBalance: round2(members.reduce((s, m) => s + m.outstandingBalance, 0)),
      };
    });

    const ageingSummary = DEBTOR_AGEING_BUCKETS.map((b) => {
      const members = records.filter((r) => r.ageingBucket === b.key);
      return {
        key: b.key,
        label: b.label,
        shortLabel: b.shortLabel,
        count: members.length,
        totalBalance: round2(members.reduce((s, m) => s + m.outstandingBalance, 0)),
      };
    });

    const canManage = isDebtorAdmin(req.authUser);
    const commLogs = (db.debtorCommLogs || [])
      .filter((l) => l.businessId === bizId)
      .sort((a, b) => String(b.sentAt).localeCompare(String(a.sentAt)))
      .slice(0, canManage ? 300 : 50);

    const smsReady = Boolean(biz.smsSettings?.enabled && biz.smsSettings?.apiKey);
    const whatsappReady = Boolean(
      biz.whatsappSettings?.enabled &&
        biz.whatsappSettings?.phoneNumberId &&
        biz.whatsappSettings?.accessToken
    );

    res.json({
      businessId: bizId,
      businessName: biz.name,
      businessPhone: biz.phone || '',
      currency: biz.currency || 'GHS',
      canManage,
      smsReady,
      smsProvider: biz.smsSettings?.provider || 'arkesel',
      smsSenderId: biz.smsSettings?.senderId || '',
      whatsappReady,
      settings,
      groups,
      records,
      groupSummary,
      ageingSummary,
      totalOutstanding: round2(records.reduce((s, r) => s + r.outstandingBalance, 0)),
      commLogs,
    });
  });

  // Create custom debtor group (Admin only)
  app.post('/api/debtor-centre/groups', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    ensureArrays(db);
    if (!isDebtorAdmin(req.authUser)) {
      res.status(403).json({ error: 'Only authorised administrators can create debtor groups.' });
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;
    const bizId = String(body.businessId || '').trim();
    if (!assertBusinessAccess(db, req.authUser!, bizId, res)) return;
    const biz = db.businesses.find((b) => b.id === bizId)!;

    const name = String(body.name || '').trim();
    const description = String(body.description || '').trim();
    const messageTemplate = String(body.messageTemplate || '').trim();
    if (!name || !messageTemplate) {
      res.status(400).json({ error: 'Group name and message template are required.' });
      return;
    }

    const existing = resolveDebtorGroupsForBusiness(biz, db.debtorGroups || []);
    let key = normalizeGroupKey(String(body.key || name));
    if (existing.some((g) => g.key === key)) {
      key = `${key}_${Date.now().toString(36).slice(-4)}`;
    }

    const group: DebtorGroupConfig = {
      id: `dg-${bizId}-${key}-${Date.now().toString(36)}`,
      businessId: bizId,
      key,
      name,
      description,
      messageTemplate,
      isSystem: false,
      sortOrder: existing.length + 1,
      active: body.active !== false,
      minDaysOverdue:
        body.minDaysOverdue !== undefined && Number.isFinite(Number(body.minDaysOverdue))
          ? Math.max(0, Math.round(Number(body.minDaysOverdue)))
          : undefined,
      updatedAt: new Date().toISOString(),
      updatedBy: req.authUser!.fullName,
    };

    db.debtorGroups!.push(group);
    appendAudit(db, req.authUser!, 'created debtor group', group.name, `${biz.name} (${group.key})`);
    saveDb(db);
    res.status(201).json(group);
  });

  // Update debtor group or template (Admin only) — materializes system default override if editing a default group
  app.patch('/api/debtor-centre/groups/:key', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    ensureArrays(db);
    if (!isDebtorAdmin(req.authUser)) {
      res.status(403).json({ error: 'Only authorised administrators can edit debtor groups and message templates.' });
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;
    const bizId = String(body.businessId || '').trim();
    if (!assertBusinessAccess(db, req.authUser!, bizId, res)) return;
    const biz = db.businesses.find((b) => b.id === bizId)!;
    const key = String(req.params.key || '').trim();

    const resolved = resolveDebtorGroupsForBusiness(biz, db.debtorGroups || []);
    const current = resolved.find((g) => g.key === key || g.id === key);
    if (!current) {
      res.status(404).json({ error: 'Debtor group not found.' });
      return;
    }

    const updated: DebtorGroupConfig = {
      ...current,
      name: body.name !== undefined && String(body.name).trim() ? String(body.name).trim() : current.name,
      description: body.description !== undefined ? String(body.description).trim() : current.description,
      messageTemplate:
        body.messageTemplate !== undefined && String(body.messageTemplate).trim()
          ? String(body.messageTemplate).trim()
          : current.messageTemplate,
      active: body.active !== undefined ? Boolean(body.active) : current.active,
      minDaysOverdue:
        body.minDaysOverdue === null
          ? undefined
          : body.minDaysOverdue !== undefined && Number.isFinite(Number(body.minDaysOverdue))
            ? Math.max(0, Math.round(Number(body.minDaysOverdue)))
            : current.minDaysOverdue,
      updatedAt: new Date().toISOString(),
      updatedBy: req.authUser!.fullName,
    };

    const idx = db.debtorGroups!.findIndex((g) => g.businessId === bizId && g.key === current.key);
    if (idx === -1) db.debtorGroups!.push(updated);
    else db.debtorGroups![idx] = updated;

    appendAudit(db, req.authUser!, 'updated debtor group', updated.name, `${biz.name} (${updated.key})`);
    saveDb(db);
    res.json(updated);
  });

  // Update debtor classification profile linked to an existing Customer (Admin only)
  app.put('/api/debtor-centre/profiles/:customerId', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    ensureArrays(db);
    if (!isDebtorAdmin(req.authUser)) {
      res.status(403).json({ error: 'Only authorised administrators can modify debtor classifications.' });
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;
    const bizId = String(body.businessId || '').trim();
    if (!assertBusinessAccess(db, req.authUser!, bizId, res)) return;
    const customerId = String(req.params.customerId || '').trim();

    const biz = db.businesses.find((b) => b.id === bizId)!;
    const cust = db.customers.find((c) => c.id === customerId && c.businessId === bizId);
    if (!cust) {
      res.status(404).json({ error: 'Customer not found in this business.' });
      return;
    }

    const allowedArrangements = new Set<DebtorArrangementStatus>(['none', 'promised', 'installment', 'escalated']);
    const allowedFollowUps = new Set<DebtorFollowUpStatus>([
      'pending_reminder',
      'reminder_sent',
      'awaiting_payment',
      'payment_promised',
      'partially_paid',
      'payment_received',
      'follow_up_required',
      'escalated',
      'resolved',
    ]);
    const allowedParty = new Set<DebtorCustomerPartyType>(['individual', 'organization']);

    const groups = resolveDebtorGroupsForBusiness(biz, db.debtorGroups || []);
    const groupKeys = new Set(groups.map((g) => g.key));

    // Check current live balance before permitting "resolved"
    const bizPrintJobs = (db.printJobs || []).filter((j) => j.businessId === bizId);
    const liveBalance = round2(
      (db.invoices || [])
        .filter(
          (i) =>
            i.businessId === bizId &&
            i.customerId === customerId &&
            getInvoiceCollectibleBalance(i) > 0.01 &&
            getInvoicePrintJobGate(i, bizPrintJobs).eligibleForDebtors
        )
        .reduce((s, i) => s + getInvoiceCollectibleBalance(i), 0)
    );

    if (body.followUpStatus === 'resolved' && liveBalance > 0.01) {
      res.status(400).json({
        error: `Cannot mark as Resolved while outstanding balance is ${biz.currency} ${liveBalance.toFixed(2)}. Record full payment or an authorised write-off first.`,
      });
      return;
    }

    if (body.manualGroupKey && !groupKeys.has(String(body.manualGroupKey))) {
      res.status(400).json({ error: 'Selected debtor group does not exist for this business.' });
      return;
    }

    const existingIdx = db.debtorProfiles!.findIndex(
      (p) => p.businessId === bizId && p.customerId === customerId
    );
    const prev: DebtorClassificationProfile =
      existingIdx >= 0
        ? db.debtorProfiles![existingIdx]
        : {
            id: `dp-${bizId}-${customerId}`,
            businessId: bizId,
            customerId,
            autoClassified: true,
            updatedAt: new Date().toISOString(),
          };

    const manualGroupKey =
      body.manualGroupKey === null || body.manualGroupKey === '' || body.autoClassified === true
        ? null
        : body.manualGroupKey !== undefined
          ? String(body.manualGroupKey)
          : prev.manualGroupKey ?? null;

    const nextArrangement =
      body.arrangementStatus !== undefined && allowedArrangements.has(body.arrangementStatus as DebtorArrangementStatus)
        ? (body.arrangementStatus as DebtorArrangementStatus)
        : prev.arrangementStatus;

    const nextFollowUp =
      body.followUpStatus !== undefined && allowedFollowUps.has(body.followUpStatus as DebtorFollowUpStatus)
        ? (body.followUpStatus as DebtorFollowUpStatus)
        : prev.followUpStatus;

    const nextParty =
      body.customerPartyType !== undefined && allowedParty.has(body.customerPartyType as DebtorCustomerPartyType)
        ? (body.customerPartyType as DebtorCustomerPartyType)
        : prev.customerPartyType;

    const rawInstallment = body.agreedInstallmentAmount;
    const agreedInstallmentAmount =
      rawInstallment === null || rawInstallment === ''
        ? undefined
        : rawInstallment !== undefined && Number.isFinite(Number(rawInstallment)) && Number(rawInstallment) >= 0
          ? round2(Number(rawInstallment))
          : prev.agreedInstallmentAmount;

    const escalating = nextArrangement === 'escalated' || nextFollowUp === 'escalated';
    const next: DebtorClassificationProfile = {
      ...prev,
      manualGroupKey,
      autoClassified: !manualGroupKey,
      customerPartyType: nextParty,
      arrangementStatus: nextArrangement,
      agreedInstallmentAmount,
      nextInstallmentDueDate:
        body.nextInstallmentDueDate !== undefined
          ? String(body.nextInstallmentDueDate || '').trim() || undefined
          : prev.nextInstallmentDueDate,
      promisedPaymentDate:
        body.promisedPaymentDate !== undefined
          ? String(body.promisedPaymentDate || '').trim() || undefined
          : prev.promisedPaymentDate,
      followUpStatus: nextFollowUp,
      missedPromisesCount:
        body.missedPromisesCount !== undefined && Number.isFinite(Number(body.missedPromisesCount))
          ? Math.max(0, Math.round(Number(body.missedPromisesCount)))
          : prev.missedPromisesCount,
      ignoredRemindersCount:
        body.ignoredRemindersCount !== undefined && Number.isFinite(Number(body.ignoredRemindersCount))
          ? Math.max(0, Math.round(Number(body.ignoredRemindersCount)))
          : prev.ignoredRemindersCount,
      notes: body.notes !== undefined ? String(body.notes || '').trim() : prev.notes,
      escalatedAt: escalating ? prev.escalatedAt || new Date().toISOString() : undefined,
      escalatedBy: escalating ? prev.escalatedBy || req.authUser!.fullName : undefined,
      updatedAt: new Date().toISOString(),
      updatedBy: req.authUser!.fullName,
    };

    if (existingIdx >= 0) db.debtorProfiles![existingIdx] = next;
    else db.debtorProfiles!.push(next);

    // Sync customer partyType on existing Customer record if explicitly changed (non-destructive)
    if (nextParty && cust.partyType !== nextParty) {
      cust.partyType = nextParty;
    }

    appendAudit(
      db,
      req.authUser!,
      'updated debtor classification',
      cust.name,
      `Group: ${manualGroupKey || 'Auto'} · Arrangement: ${nextArrangement || 'none'} · Status: ${nextFollowUp || 'default'}`
    );
    saveDb(db);
    res.json(next);
  });

  // Update reminder settings (Admin only)
  app.put('/api/debtor-centre/settings', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    ensureArrays(db);
    if (!isDebtorAdmin(req.authUser)) {
      res.status(403).json({ error: 'Only authorised administrators can configure debtor reminder settings.' });
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;
    const bizId = String(body.businessId || '').trim();
    if (!assertBusinessAccess(db, req.authUser!, bizId, res)) return;

    const current = getBizSettings(db, bizId);
    const cooldown = Number(body.duplicateCooldownHours ?? current.duplicateCooldownHours);
    const longDays = Number(body.longOutstandingDays ?? current.longOutstandingDays);
    const criticalThreshold = Number(body.criticalMissedPromisesThreshold ?? current.criticalMissedPromisesThreshold);

    const updated: DebtorReminderSettings = {
      businessId: bizId,
      duplicateCooldownHours: Number.isFinite(cooldown) ? Math.min(168, Math.max(1, Math.round(cooldown))) : 24,
      longOutstandingDays: Number.isFinite(longDays) ? Math.min(365, Math.max(15, Math.round(longDays))) : 60,
      criticalMissedPromisesThreshold: Number.isFinite(criticalThreshold)
        ? Math.min(10, Math.max(1, Math.round(criticalThreshold)))
        : 2,
      autoRemindersEnabled:
        body.autoRemindersEnabled !== undefined ? Boolean(body.autoRemindersEnabled) : current.autoRemindersEnabled,
      updatedAt: new Date().toISOString(),
      updatedBy: req.authUser!.fullName,
    };

    const idx = db.debtorReminderSettings!.findIndex((s) => s.businessId === bizId);
    if (idx >= 0) db.debtorReminderSettings![idx] = updated;
    else db.debtorReminderSettings!.push(updated);

    appendAudit(
      db,
      req.authUser!,
      'updated debtor reminder settings',
      bizId,
      `Cooldown: ${updated.duplicateCooldownHours}h · Long-outstanding: ${updated.longOutstandingDays}d · Auto: ${updated.autoRemindersEnabled ? 'On' : 'Off'}`
    );
    saveDb(db);
    res.json(updated);
  });

  // Send individual or bulk debtor reminders (Admin only, explicit approval, uses existing Arkesel SMS / configured WhatsApp)
  app.post('/api/debtor-centre/send', requireAuth, async (req: AuthedRequest, res) => {
    const db = getDb();
    ensureArrays(db);
    if (!isDebtorAdmin(req.authUser)) {
      res.status(403).json({ error: 'Only authorised administrators can approve and send debtor reminders.' });
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;
    const bizId = String(body.businessId || '').trim();
    if (!assertBusinessAccess(db, req.authUser!, bizId, res)) return;
    const biz = db.businesses.find((b) => b.id === bizId)!;

    const channel: DebtorCommChannel = body.channel === 'whatsapp' ? 'whatsapp' : 'sms';
    if (channel === 'sms' && (!biz.smsSettings?.enabled || !biz.smsSettings?.apiKey)) {
      res.status(400).json({
        error: `Arkesel SMS is not activated for ${biz.name}. Configure Sender ID and API key in Businesses → SMS settings first.`,
      });
      return;
    }
    if (
      channel === 'whatsapp' &&
      (!biz.whatsappSettings?.enabled ||
        !biz.whatsappSettings?.phoneNumberId ||
        !biz.whatsappSettings?.accessToken)
    ) {
      res.status(400).json({
        error: `WhatsApp Business Cloud API is not configured for ${biz.name}. Use SMS or complete WhatsApp setup first.`,
      });
      return;
    }

    const recipients = Array.isArray(body.recipients)
      ? (body.recipients as Array<{ customerId?: string; message?: string; forceResend?: boolean }>)
      : [];
    if (recipients.length === 0) {
      res.status(400).json({ error: 'Select at least one debtor to send a reminder.' });
      return;
    }

    const settings = getBizSettings(db, bizId);
    const groups = resolveDebtorGroupsForBusiness(biz, db.debtorGroups || []);
    const records = buildDebtorRecordsForBusiness({
      business: biz,
      customers: db.customers || [],
      invoices: db.invoices || [],
      payments: db.payments || [],
      printJobs: db.printJobs || [],
      groups,
      profiles: db.debtorProfiles || [],
      commLogs: db.debtorCommLogs || [],
      settings,
    });
    const recordMap = new Map(records.map((r) => [r.customerId, r]));
    const cooldownMs = Math.max(1, settings.duplicateCooldownHours) * 3600000;
    const nowMs = Date.now();
    const seenInBatch = new Set<string>();

    let sent = 0;
    let failed = 0;
    let blockedDuplicates = 0;
    let blockedInvalid = 0;
    const results: DebtorCommunicationLog[] = [];

    for (const item of recipients) {
      const custId = String(item?.customerId || '').trim();
      const rec = recordMap.get(custId);
      if (!rec) {
        blockedInvalid += 1;
        continue;
      }
      if (!rec.phone) {
        const failLog: DebtorCommunicationLog = {
          id: `dcl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          businessId: bizId,
          customerId: rec.customerId,
          customerName: rec.customerName,
          phone: '',
          debtorGroupKey: rec.groupKey,
          debtorGroupName: rec.groupName,
          channel,
          invoiceIds: rec.invoiceIds,
          invoiceNumbers: rec.invoiceNumbers,
          outstandingBalanceAtSend: rec.outstandingBalance,
          message: String(item.message || ''),
          status: 'failed',
          deliveryStatus: 'no_phone',
          provider: channel === 'sms' ? biz.smsSettings?.provider || 'arkesel' : 'whatsapp-cloud',
          detail: 'Customer has no telephone number on file.',
          dedupeKey: '',
          sentBy: req.authUser!.fullName,
          sentAt: new Date().toISOString(),
        };
        db.debtorCommLogs!.unshift(failLog);
        results.push(failLog);
        failed += 1;
        continue;
      }

      const bizMoneyAccounts = (db.moneyAccounts || []).filter((m) => m.businessId === bizId);
      const rawMessage = String(item.message || '').trim()
        ? String(item.message).trim()
        : renderDebtorMessageTemplate(rec.assignedTemplate, rec, biz, bizMoneyAccounts);

      const unresolved = findUnresolvedPlaceholders(rawMessage);
      if (unresolved.length > 0) {
        const errLog: DebtorCommunicationLog = {
          id: `dcl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          businessId: bizId,
          customerId: rec.customerId,
          customerName: rec.customerName,
          phone: rec.phone,
          debtorGroupKey: rec.groupKey,
          debtorGroupName: rec.groupName,
          channel,
          invoiceIds: rec.invoiceIds,
          invoiceNumbers: rec.invoiceNumbers,
          outstandingBalanceAtSend: rec.outstandingBalance,
          message: rawMessage,
          status: 'failed',
          deliveryStatus: 'unresolved_placeholder',
          provider: channel === 'sms' ? biz.smsSettings?.provider || 'arkesel' : 'whatsapp-cloud',
          detail: `Blocked: unresolved placeholder(s): ${unresolved.join(', ')}`,
          dedupeKey: '',
          sentBy: req.authUser!.fullName,
          sentAt: new Date().toISOString(),
        };
        db.debtorCommLogs!.unshift(errLog);
        results.push(errLog);
        blockedInvalid += 1;
        continue;
      }

      const dedupeKey = makeDedupeKey(bizId, rec.customerId, channel, rawMessage);
      const isRecentDuplicate =
        !item.forceResend &&
        (seenInBatch.has(dedupeKey) ||
          (db.debtorCommLogs || []).some(
            (l) =>
              l.businessId === bizId &&
              l.status === 'sent' &&
              l.dedupeKey === dedupeKey &&
              nowMs - new Date(l.sentAt).getTime() < cooldownMs
          ));

      if (isRecentDuplicate) {
        const dupLog: DebtorCommunicationLog = {
          id: `dcl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          businessId: bizId,
          customerId: rec.customerId,
          customerName: rec.customerName,
          phone: rec.phone,
          debtorGroupKey: rec.groupKey,
          debtorGroupName: rec.groupName,
          channel,
          invoiceIds: rec.invoiceIds,
          invoiceNumbers: rec.invoiceNumbers,
          outstandingBalanceAtSend: rec.outstandingBalance,
          message: rawMessage,
          status: 'duplicate_blocked',
          deliveryStatus: 'duplicate_prevented',
          provider: channel === 'sms' ? biz.smsSettings?.provider || 'arkesel' : 'whatsapp-cloud',
          detail: `Prevented accidental duplicate send (already sent within last ${settings.duplicateCooldownHours}h).`,
          dedupeKey,
          sentBy: req.authUser!.fullName,
          sentAt: new Date().toISOString(),
        };
        db.debtorCommLogs!.unshift(dupLog);
        results.push(dupLog);
        blockedDuplicates += 1;
        continue;
      }

      seenInBatch.add(dedupeKey);
      const sendRes =
        channel === 'whatsapp'
          ? await sendWhatsappViaCloudApi(biz, rec.phone, rawMessage)
          : await sendSmsViaGateway(biz, rec.phone, rawMessage);

      const log: DebtorCommunicationLog = {
        id: `dcl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        businessId: bizId,
        customerId: rec.customerId,
        customerName: rec.customerName,
        phone: sendRes.recipient || rec.phone,
        debtorGroupKey: rec.groupKey,
        debtorGroupName: rec.groupName,
        channel,
        invoiceIds: rec.invoiceIds,
        invoiceNumbers: rec.invoiceNumbers,
        outstandingBalanceAtSend: rec.outstandingBalance,
        message: rawMessage,
        status: sendRes.ok ? 'sent' : 'failed',
        deliveryStatus: sendRes.ok ? 'queued' : 'failed',
        provider: sendRes.provider,
        messageId: sendRes.messageId,
        detail: sendRes.detail,
        dedupeKey,
        sentBy: req.authUser!.fullName,
        sentAt: new Date().toISOString(),
      };
      db.debtorCommLogs!.unshift(log);
      results.push(log);

      if (sendRes.ok) {
        sent += 1;
        // Update follow-up status automatically to reminder_sent unless already escalated/promised/partially_paid
        const pIdx = db.debtorProfiles!.findIndex(
          (p) => p.businessId === bizId && p.customerId === rec.customerId
        );
        if (pIdx >= 0) {
          const p = db.debtorProfiles![pIdx];
          if (!p.followUpStatus || p.followUpStatus === 'pending_reminder') {
            p.followUpStatus = 'reminder_sent';
            p.updatedAt = new Date().toISOString();
          }
        } else {
          db.debtorProfiles!.push({
            id: `dp-${bizId}-${rec.customerId}`,
            businessId: bizId,
            customerId: rec.customerId,
            autoClassified: true,
            followUpStatus: 'reminder_sent',
            updatedAt: new Date().toISOString(),
            updatedBy: req.authUser!.fullName,
          });
        }
      } else {
        failed += 1;
      }
    }

    if (db.debtorCommLogs!.length > 5000) db.debtorCommLogs!.length = 5000;
    appendAudit(
      db,
      req.authUser!,
      `sent ${channel.toUpperCase()} debtor reminders`,
      biz.name,
      `Sent ${sent} · Failed ${failed} · Duplicate blocked ${blockedDuplicates} · Invalid ${blockedInvalid}`
    );
    saveDb(db);
    res.json({ sent, failed, blockedDuplicates, blockedInvalid, results });
  });

  // Resend a failed communication log entry (Admin only)
  app.post('/api/debtor-centre/comm-logs/:id/resend', requireAuth, async (req: AuthedRequest, res) => {
    const db = getDb();
    ensureArrays(db);
    if (!isDebtorAdmin(req.authUser)) {
      res.status(403).json({ error: 'Only authorised administrators can resend debtor messages.' });
      return;
    }
    const orig = (db.debtorCommLogs || []).find((l) => l.id === req.params.id);
    if (!orig) {
      res.status(404).json({ error: 'Communication log entry not found.' });
      return;
    }
    if (!assertBusinessAccess(db, req.authUser!, orig.businessId, res)) return;
    if (orig.status !== 'failed') {
      res.status(400).json({ error: 'Only failed messages can be resent directly.' });
      return;
    }
    const biz = db.businesses.find((b) => b.id === orig.businessId)!;
    const unresolved = findUnresolvedPlaceholders(orig.message);
    if (unresolved.length > 0) {
      res.status(400).json({
        error: `Cannot resend: unresolved placeholder(s): ${unresolved.join(', ')}. Edit and send a new message from the Communication Centre.`,
      });
      return;
    }
    // Check customer still has eligible unpaid balance (do not nag settled/undelivered invoices)
    const bizPrintJobs = (db.printJobs || []).filter((j) => j.businessId === orig.businessId);
    const liveBalance = round2(
      (db.invoices || [])
        .filter(
          (i) =>
            i.businessId === orig.businessId &&
            i.customerId === orig.customerId &&
            getInvoiceCollectibleBalance(i) > 0.01 &&
            getInvoicePrintJobGate(i, bizPrintJobs).eligibleForDebtors
        )
        .reduce((s, i) => s + getInvoiceCollectibleBalance(i), 0)
    );
    if (liveBalance <= 0.01) {
      res.status(400).json({ error: 'This customer no longer has an eligible unpaid balance to remind.' });
      return;
    }

    const sendRes =
      orig.channel === 'whatsapp'
        ? await sendWhatsappViaCloudApi(biz, orig.phone, orig.message)
        : await sendSmsViaGateway(biz, orig.phone, orig.message);

    const retryLog: DebtorCommunicationLog = {
      ...orig,
      id: `dcl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      outstandingBalanceAtSend: liveBalance,
      status: sendRes.ok ? 'sent' : 'failed',
      deliveryStatus: sendRes.ok ? 'queued' : 'failed',
      provider: sendRes.provider,
      messageId: sendRes.messageId,
      detail: sendRes.detail,
      resentFromId: orig.id,
      sentBy: req.authUser!.fullName,
      sentAt: new Date().toISOString(),
    };
    db.debtorCommLogs!.unshift(retryLog);
    appendAudit(
      db,
      req.authUser!,
      `resent debtor ${orig.channel.toUpperCase()}`,
      orig.customerName,
      sendRes.ok ? 'Retry queued' : sendRes.detail
    );
    saveDb(db);
    res.json(retryLog);
  });

  // Debtor Reports (all 11 required reports with daily/weekly/monthly/quarterly/annual filters)
  app.get('/api/debtor-centre/reports', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    ensureArrays(db);
    if (!isDebtorAdmin(req.authUser)) {
      res.status(403).json({ error: 'Only authorised administrators can access debtor recovery reports.' });
      return;
    }
    const bizId = String(req.query.businessId || '').trim();
    if (!assertBusinessAccess(db, req.authUser!, bizId, res)) return;
    const biz = db.businesses.find((b) => b.id === bizId)!;

    const rawPeriod = String(req.query.period || 'all').toLowerCase() as DebtorReportPeriod;
    const period: DebtorReportPeriod = ['daily', 'weekly', 'monthly', 'quarterly', 'annual', 'all'].includes(rawPeriod)
      ? rawPeriod
      : 'all';
    const range = resolveDebtorReportRange(
      period,
      req.query.from ? String(req.query.from) : undefined,
      req.query.to ? String(req.query.to) : undefined
    );
    const inRange = (iso?: string) => {
      const d = String(iso || '').slice(0, 10);
      return Boolean(d && d >= range.from && d <= range.to);
    };

    const groups = resolveDebtorGroupsForBusiness(biz, db.debtorGroups || []);
    const settings = getBizSettings(db, bizId);
    const records = buildDebtorRecordsForBusiness({
      business: biz,
      customers: db.customers || [],
      invoices: db.invoices || [],
      payments: db.payments || [],
      printJobs: db.printJobs || [],
      groups,
      profiles: db.debtorProfiles || [],
      commLogs: db.debtorCommLogs || [],
      settings,
    });

    const totalOutstanding = round2(records.reduce((s, r) => s + r.outstandingBalance, 0));
    const totalOverdue = round2(
      records.filter((r) => r.daysOutstanding > 0).reduce((s, r) => s + r.outstandingBalance, 0)
    );
    const totalLongOutstanding = round2(
      records.filter((r) => r.groupKey === 'long_outstanding' || r.daysOutstanding > settings.longOutstandingDays)
        .reduce((s, r) => s + r.outstandingBalance, 0)
    );
    const totalInstallment = round2(
      records.filter((r) => r.groupKey === 'installment' || r.arrangementStatus === 'installment')
        .reduce((s, r) => s + r.outstandingBalance, 0)
    );
    const totalCorporate = round2(
      records.filter((r) => r.partyType === 'organization' || r.groupKey === 'corporate')
        .reduce((s, r) => s + r.outstandingBalance, 0)
    );

    const byGroup = groups.map((g) => {
      const members = records.filter((r) => r.groupKey === g.key);
      return {
        key: g.key,
        name: g.name,
        count: members.length,
        totalBalance: round2(members.reduce((s, m) => s + m.outstandingBalance, 0)),
      };
    });

    const ageingAnalysis = DEBTOR_AGEING_BUCKETS.map((b) => {
      const members = records.filter((r) => r.ageingBucket === b.key);
      return {
        key: b.key,
        label: b.label,
        count: members.length,
        totalBalance: round2(members.reduce((s, m) => s + m.outstandingBalance, 0)),
      };
    });

    const recoveryHistory = (db.payments || [])
      .filter((p) => p.businessId === bizId && inRange(p.paymentDate))
      .sort((a, b) => String(b.paymentDate || '').localeCompare(String(a.paymentDate || '')))
      .slice(0, 300)
      .map((p) => ({
        id: p.id,
        date: p.paymentDate,
        receiptNumber: p.receiptNumber,
        invoiceNumber: p.invoiceNumber,
        customerName: p.customerName,
        method: p.method,
        amount: round2(p.amount),
      }));

    const smsHistory = (db.debtorCommLogs || [])
      .filter((l) => l.businessId === bizId && inRange(l.sentAt))
      .sort((a, b) => String(b.sentAt || '').localeCompare(String(a.sentAt || '')))
      .slice(0, 300);

    // Cross-business summary strictly limited to businesses the caller is allowed to access
    const allowedBusinesses = isGlobalAdmin(req.authUser)
      ? db.businesses
      : db.businesses.filter((b) => b.id === req.authUser!.businessId);
    const byBusiness = allowedBusinesses.map((b) => {
      const bGroups = resolveDebtorGroupsForBusiness(b, db.debtorGroups || []);
      const bRecs = buildDebtorRecordsForBusiness({
        business: b,
        customers: db.customers || [],
        invoices: db.invoices || [],
        payments: db.payments || [],
        printJobs: db.printJobs || [],
        groups: bGroups,
        profiles: db.debtorProfiles || [],
        commLogs: db.debtorCommLogs || [],
        settings: getBizSettings(db, b.id),
      });
      return {
        businessId: b.id,
        businessName: b.name,
        currency: b.currency || 'GHS',
        debtorCount: bRecs.length,
        totalOutstanding: round2(bRecs.reduce((s, r) => s + r.outstandingBalance, 0)),
        overdueBalance: round2(bRecs.filter((r) => r.daysOutstanding > 0).reduce((s, r) => s + r.outstandingBalance, 0)),
      };
    });

    res.json({
      businessId: bizId,
      businessName: biz.name,
      currency: biz.currency || 'GHS',
      period,
      range,
      summary: {
        totalOutstanding,
        totalOverdue,
        totalLongOutstanding,
        totalInstallment,
        totalCorporate,
        debtorCount: records.length,
        recoveredInPeriod: round2(recoveryHistory.reduce((s, p) => s + p.amount, 0)),
        smsSentInPeriod: smsHistory.filter((l) => l.status === 'sent').length,
        smsFailedInPeriod: smsHistory.filter((l) => l.status === 'failed').length,
      },
      byGroup,
      byCustomer: records.map((r) => ({
        customerId: r.customerId,
        customerName: r.customerName,
        phone: r.phone,
        partyType: r.partyType,
        groupName: r.groupName,
        ageingLabel: r.ageingLabel,
        daysOutstanding: r.daysOutstanding,
        originalAmount: r.originalInvoiceAmount,
        amountPaid: r.amountPaid,
        outstandingBalance: r.outstandingBalance,
        followUpStatus: r.followUpStatus,
      })),
      ageingAnalysis,
      recoveryHistory,
      smsHistory,
      byBusiness,
    });
  });
}
