import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Link2,
  MessageCircle,
  Plus,
  QrCode,
  RefreshCw,
  Send,
  Smartphone,
  Trash2,
  Unlink,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { formatDateTime, safeExternalUrl } from '../lib/format';
import type {
  BulkSmsAudienceGroup,
  Business,
  BusinessWhatsappSettings,
  WhatsappSessionStatus,
} from '../types/ggap';
import { StatusLabel } from './UiPrimitives';

interface WhatsappLinkSettingsCardProps {
  business: Business;
  readOnly?: boolean;
  onSaved?: () => void;
  onSessionChange?: (session: WhatsappSessionStatus) => void;
}

export function WhatsappLinkSettingsCard({
  business,
  readOnly = false,
  onSaved,
  onSessionChange,
}: WhatsappLinkSettingsCardProps) {
  const { refreshWorkspace, toast } = useApp();

  const buildDefaults = (): BusinessWhatsappSettings => ({
    enabled: business.whatsappSettings?.enabled ?? false,
    mode: business.whatsappSettings?.mode ?? 'web_qr',
    businessPhone: business.whatsappSettings?.businessPhone ?? business.phone ?? '',
    wabaId: business.whatsappSettings?.wabaId ?? '',
    phoneNumberId: business.whatsappSettings?.phoneNumberId ?? '',
    hasAccessToken: business.whatsappSettings?.hasAccessToken ?? false,
    accessTokenMasked: business.whatsappSettings?.accessTokenMasked ?? '',
    defaultTemplateName: business.whatsappSettings?.defaultTemplateName ?? '',
    defaultTemplateLang: business.whatsappSettings?.defaultTemplateLang ?? 'en',
    broadcastListName: business.whatsappSettings?.broadcastListName ?? '',
    linkedBroadcastUrl: business.whatsappSettings?.linkedBroadcastUrl ?? '',
    broadcastLists: business.whatsappSettings?.broadcastLists
      ? [...business.whatsappSettings.broadcastLists]
      : [],
    linkedPhone: business.whatsappSettings?.linkedPhone,
    linkedName: business.whatsappSettings?.linkedName,
    lastConnectedAt: business.whatsappSettings?.lastConnectedAt,
    lastTestedAt: business.whatsappSettings?.lastTestedAt,
    lastTestStatus: business.whatsappSettings?.lastTestStatus,
  });

  const [form, setForm] = useState<BusinessWhatsappSettings>(buildDefaults);
  const [tokenInput, setTokenInput] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [saving, setSaving] = useState(false);

  const [session, setSession] = useState<WhatsappSessionStatus | null>(null);
  const [sessionBusy, setSessionBusy] = useState(false);
  const [linkMethod, setLinkMethod] = useState<'qr' | 'code'>('qr');
  const [pairPhone, setPairPhone] = useState(
    business.whatsappSettings?.businessPhone || business.phone || ''
  );

  const [newListName, setNewListName] = useState('');
  const [newListGroup, setNewListGroup] = useState<BulkSmsAudienceGroup | 'all'>('customers');
  const [newListUrl, setNewListUrl] = useState('');

  const [testPhone, setTestPhone] = useState(
    business.whatsappSettings?.businessPhone || business.phone || ''
  );
  const [testMessage, setTestMessage] = useState('');
  const [testingWa, setTestingWa] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    detail: string;
    messageId?: string;
  } | null>(null);
  const [groupBusy, setGroupBusy] = useState(false);

  useEffect(() => {
    setForm(buildDefaults());
    setTokenInput('');
    const fallbackPhone = business.whatsappSettings?.businessPhone || business.phone || '';
    setTestPhone(fallbackPhone);
    setPairPhone(fallbackPhone);
    setTestResult(null);
  }, [business.id, business.whatsappSettings]);

  useEffect(() => {
    let cancelled = false;
    async function loadSession() {
      try {
        const s = await api.getWhatsappSession(business.id);
        if (!cancelled) {
          setSession(s);
          onSessionChange?.(s);
        }
      } catch {
        // ignore session poll failure on mount
      }
    }
    void loadSession();
    return () => {
      cancelled = true;
    };
  }, [business.id]);

  useEffect(() => {
    if (!session || (session.state !== 'qr' && session.state !== 'connecting')) return;
    let cancelled = false;
    const timer = setInterval(() => {
      void api
        .getWhatsappSession(business.id)
        .then((next) => {
          if (cancelled) return;
          setSession(next);
          onSessionChange?.(next);
          if (next.state === 'connected') {
            toast(
              `WhatsApp connected${next.linkedPhone ? ` (+${next.linkedPhone})` : ''}! 1-click bulk sending is now ready.`
            );
            void refreshWorkspace({ silent: true });
          }
        })
        .catch(() => {});
    }, 2500);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [business.id, session?.state]);

  const isDeviceLinked = session?.state === 'connected';
  const hasToken = Boolean(tokenInput.trim()) || Boolean(form.hasAccessToken);
  const isCloudLinked =
    form.enabled &&
    form.mode === 'cloud_api' &&
    Boolean(form.phoneNumberId?.trim()) &&
    hasToken;
  const hasBroadcastLinks =
    Boolean(form.broadcastListName?.trim()) ||
    Boolean(form.linkedBroadcastUrl?.trim()) ||
    (form.broadcastLists?.length || 0) > 0;
  const isListLinked = form.enabled && !isCloudLinked && !isDeviceLinked && hasBroadcastLinks;

  async function startQrLink(resetAuth = true) {
    setLinkMethod('qr');
    setSessionBusy(true);
    try {
      const next = await api.connectWhatsappSession(business.id, { resetAuth });
      setSession(next);
      onSessionChange?.(next);
      setForm((prev) => ({ ...prev, enabled: true, mode: 'web_qr' }));
      if (next.state === 'connected') {
        toast(`WhatsApp connected (+${next.linkedPhone || 'linked'}).`);
        await refreshWorkspace({ silent: true });
      } else if (next.qrCodeDataUrl) {
        toast('QR code ready — scan it with WhatsApp on your phone.');
      }
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSessionBusy(false);
    }
  }

  async function startPairingCodeLink() {
    const cleanPhone = pairPhone.trim();
    if (!cleanPhone) {
      toast('Enter the WhatsApp phone number on your phone first.', 'error');
      return;
    }
    setLinkMethod('code');
    setSessionBusy(true);
    try {
      const next = await api.connectWhatsappSession(business.id, {
        resetAuth: true,
        pairPhone: cleanPhone,
      });
      setSession(next);
      onSessionChange?.(next);
      setForm((prev) => ({ ...prev, enabled: true, mode: 'web_qr' }));
      if (next.pairingCode) {
        toast(`Pairing code ${next.pairingCode} generated. Enter it in WhatsApp → Linked Devices.`);
      } else if (next.state === 'connected') {
        toast(`WhatsApp connected (+${next.linkedPhone || 'linked'}).`);
        await refreshWorkspace({ silent: true });
      } else if (next.lastError) {
        toast(next.lastError, 'error');
      }
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSessionBusy(false);
    }
  }

  async function refreshSessionStatus() {
    setSessionBusy(true);
    try {
      const next = await api.getWhatsappSession(business.id);
      setSession(next);
      onSessionChange?.(next);
      if (next.state === 'connected') {
        await refreshWorkspace({ silent: true });
      }
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSessionBusy(false);
    }
  }

  async function unlinkDevice() {
    setSessionBusy(true);
    try {
      const next = await api.disconnectWhatsappSession(business.id, true);
      setSession(next);
      onSessionChange?.(next);
      await refreshWorkspace({ silent: true });
      toast('WhatsApp device unlinked.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSessionBusy(false);
    }
  }

  async function copyPairingCode(code: string) {
    try {
      await navigator.clipboard.writeText(code.replace(/-/g, ''));
      toast(`Copied pairing code ${code}`);
    } catch {
      toast('Could not copy pairing code.', 'error');
    }
  }

  async function addBroadcastList() {
    const cleanName = newListName.trim();
    if (!cleanName) {
      toast('Enter a WhatsApp Broadcast List or Group name.', 'error');
      return;
    }
    const cleanUrl = newListUrl.trim() ? safeExternalUrl(newListUrl.trim()) : '';
    if (newListUrl.trim() && !cleanUrl) {
      toast('Enter a valid https:// WhatsApp link (e.g. https://chat.whatsapp.com/...).', 'error');
      return;
    }
    setGroupBusy(true);
    try {
      const res = await api.saveWhatsappContactGroup(business.id, {
        name: cleanName,
        ...(cleanUrl ? { inviteUrl: cleanUrl } : {}),
        audienceGroup: newListGroup,
      });
      setForm((prev) => ({
        ...prev,
        enabled: true,
        mode: isDeviceLinked ? 'web_qr' : isCloudLinked ? 'cloud_api' : 'broadcast_list',
        broadcastListName: res.whatsappSettings?.broadcastListName ?? cleanName,
        linkedBroadcastUrl: res.whatsappSettings?.linkedBroadcastUrl ?? (cleanUrl || prev.linkedBroadcastUrl || ''),
        broadcastLists: res.whatsappSettings?.broadcastLists ?? [
          res.group,
          ...(prev.broadcastLists || []),
        ],
      }));
      setNewListName('');
      setNewListUrl('');
      await refreshWorkspace({ silent: true });
      toast(res.detail);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setGroupBusy(false);
    }
  }

  async function removeBroadcastList(id: string) {
    const existsOnServer = (business.whatsappSettings?.broadcastLists || []).some((x) => x.id === id);
    if (!existsOnServer) {
      setForm((prev) => ({
        ...prev,
        broadcastLists: (prev.broadcastLists || []).filter((item) => item.id !== id),
      }));
      return;
    }
    setGroupBusy(true);
    try {
      const res = await api.deleteWhatsappContactGroup(business.id, id);
      setForm((prev) => ({
        ...prev,
        broadcastListName: res.whatsappSettings?.broadcastListName ?? prev.broadcastListName,
        linkedBroadcastUrl: res.whatsappSettings?.linkedBroadcastUrl ?? prev.linkedBroadcastUrl,
        broadcastLists:
          res.whatsappSettings?.broadcastLists ??
          (prev.broadcastLists || []).filter((item) => item.id !== id),
      }));
      await refreshWorkspace({ silent: true });
      toast('WhatsApp broadcast group removed.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setGroupBusy(false);
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (form.linkedBroadcastUrl?.trim() && !safeExternalUrl(form.linkedBroadcastUrl.trim())) {
      toast('Broadcast link must be a valid https:// URL.', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        enabled: form.enabled,
        mode: form.mode,
        businessPhone: (form.businessPhone || '').trim(),
        wabaId: (form.wabaId || '').trim(),
        phoneNumberId: (form.phoneNumberId || '').trim(),
        defaultTemplateName: (form.defaultTemplateName || '').trim(),
        defaultTemplateLang: (form.defaultTemplateLang || 'en').trim() || 'en',
        broadcastListName: (form.broadcastListName || '').trim(),
        linkedBroadcastUrl: form.linkedBroadcastUrl?.trim()
          ? safeExternalUrl(form.linkedBroadcastUrl.trim()) || ''
          : '',
        broadcastLists: form.broadcastLists || [],
        linkedPhone: session?.linkedPhone || form.linkedPhone,
        linkedName: session?.linkedName || form.linkedName,
        lastConnectedAt: session?.lastConnectedAt || form.lastConnectedAt,
      };
      if (tokenInput.trim()) {
        payload.accessToken = tokenInput.trim();
      }
      await api.updateBusiness(business.id, { whatsappSettings: payload });
      setTokenInput('');
      await refreshWorkspace({ silent: true });
      toast('WhatsApp link settings saved.');
      onSaved?.();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  }

  async function runWhatsappTest(modeOverride?: 'web_qr' | 'cloud_api') {
    if (!testPhone.trim()) {
      toast('Enter a WhatsApp phone number to test.', 'error');
      return;
    }
    setTestingWa(true);
    setTestResult(null);
    try {
      const useMode = modeOverride || (form.mode === 'cloud_api' ? 'cloud_api' : 'web_qr');
      const res = await api.testBusinessWhatsapp(business.id, {
        phone: testPhone.trim(),
        mode: useMode,
        message:
          testMessage.trim() ||
          `Test WhatsApp message from ${business.name}. Your WhatsApp 1-click bulk sender is connected!`,
        ...(useMode === 'cloud_api'
          ? {
              phoneNumberId: form.phoneNumberId?.trim() || undefined,
              accessToken: tokenInput.trim() || undefined,
              templateName: form.defaultTemplateName?.trim() || undefined,
              templateLang: form.defaultTemplateLang?.trim() || undefined,
            }
          : {}),
      });
      setTestResult({ ok: true, detail: res.detail, messageId: res.messageId });
      toast('Test WhatsApp message delivered!');
      await refreshWorkspace({ silent: true });
    } catch (err) {
      const msg = (err as Error).message;
      setTestResult({ ok: false, detail: msg });
      toast(msg, 'error');
    } finally {
      setTestingWa(false);
    }
  }

  const statusTone: 'active' | 'pending' | 'inactive' =
    isDeviceLinked || isCloudLinked || isListLinked
      ? 'active'
      : session?.state === 'qr' || session?.state === 'connecting' || form.enabled
        ? 'pending'
        : 'inactive';

  const statusLabel = isDeviceLinked
    ? `Connected (+${session?.linkedPhone || 'WhatsApp'})`
    : isCloudLinked
      ? 'Cloud API Linked'
      : session?.state === 'qr'
        ? 'Waiting for Scan / Code'
        : session?.state === 'connecting'
          ? 'Connecting...'
          : isListLinked
            ? 'Group Saved'
            : form.enabled
              ? 'Incomplete Setup'
              : 'Not Linked';

  return (
    <form
      onSubmit={save}
      className="rounded-xl border border-border bg-card p-5 sm:p-6 space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
        <div className="flex items-center gap-2.5">
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-300">
            <MessageCircle className="size-5" />
          </span>
          <div>
            <h2 className="text-base sm:text-lg font-semibold">
              WhatsApp 1-Click Connection &amp; Broadcast Link
            </h2>
            <p className="text-xs text-muted-foreground">
              Link your phone&apos;s WhatsApp via QR Code or 8-digit Pairing Code to send bulk WhatsApp messages directly in 1 click.
            </p>
          </div>
        </div>
        <StatusLabel status={statusTone} label={statusLabel} />
      </div>

      {/* Mode Selection */}
      <div className="grid gap-3 sm:grid-cols-3">
        <button
          type="button"
          disabled={readOnly}
          onClick={() => setForm({ ...form, mode: 'web_qr', enabled: true })}
          className={`flex flex-col items-start gap-1.5 rounded-lg border p-3.5 text-left transition-colors cursor-pointer ${
            form.mode === 'web_qr'
              ? 'border-emerald-600 bg-emerald-500/10 ring-1 ring-emerald-500/30'
              : 'border-border bg-background hover:bg-muted/30'
          }`}
        >
          <div className="flex w-full items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <QrCode className="size-3.5 text-emerald-600 shrink-0" />
              1. Link WhatsApp Device (Recommended)
            </span>
            {form.mode === 'web_qr' && (
              <CheckCircle2 className="size-4 text-emerald-600 shrink-0" />
            )}
          </div>
          <p className="text-[11px] text-muted-foreground">
            Scan a QR code or enter an 8-digit pairing code with your own WhatsApp. Sends bulk messages directly in 1 click without Meta API fees.
          </p>
        </button>

        <button
          type="button"
          disabled={readOnly}
          onClick={() => setForm({ ...form, mode: 'cloud_api', enabled: true })}
          className={`flex flex-col items-start gap-1.5 rounded-lg border p-3.5 text-left transition-colors cursor-pointer ${
            form.mode === 'cloud_api'
              ? 'border-emerald-600 bg-emerald-500/10 ring-1 ring-emerald-500/30'
              : 'border-border bg-background hover:bg-muted/30'
          }`}
        >
          <div className="flex w-full items-center justify-between gap-2">
            <span className="text-xs font-semibold text-foreground">
              2. Meta Cloud API (Optional)
            </span>
            {form.mode === 'cloud_api' && (
              <CheckCircle2 className="size-4 text-emerald-600 shrink-0" />
            )}
          </div>
          <p className="text-[11px] text-muted-foreground">
            Official Meta Graph API credentials (Phone Number ID + Access Token) for high-volume template broadcasts.
          </p>
        </button>

        <button
          type="button"
          disabled={readOnly}
          onClick={() => setForm({ ...form, mode: 'broadcast_list', enabled: true })}
          className={`flex flex-col items-start gap-1.5 rounded-lg border p-3.5 text-left transition-colors cursor-pointer ${
            form.mode === 'broadcast_list'
              ? 'border-emerald-600 bg-emerald-500/10 ring-1 ring-emerald-500/30'
              : 'border-border bg-background hover:bg-muted/30'
          }`}
        >
          <div className="flex w-full items-center justify-between gap-2">
            <span className="text-xs font-semibold text-foreground">
              3. Saved Contact Groups
            </span>
            {form.mode === 'broadcast_list' && (
              <CheckCircle2 className="size-4 text-emerald-600 shrink-0" />
            )}
          </div>
          <p className="text-[11px] text-muted-foreground">
            Save selected customers into reusable groups, export contacts (.vcf), and send manually when offline.
          </p>
        </button>
      </div>

      {form.mode === 'web_qr' ? (
        <div className="space-y-4">
          {isDeviceLinked ? (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="grid size-10 place-items-center rounded-full bg-emerald-600 text-white shrink-0">
                    <CheckCircle2 className="size-5" />
                  </span>
                  <div>
                    <div className="text-sm font-semibold text-emerald-950 dark:text-emerald-100">
                      WhatsApp Device Connected
                    </div>
                    <div className="text-xs text-emerald-800 dark:text-emerald-200 tabular-nums">
                      Linked Account: <strong>+{session?.linkedPhone || form.linkedPhone}</strong>
                      {session?.linkedName ? ` (${session.linkedName})` : ''}
                      {session?.lastConnectedAt ? ` · Connected ${formatDateTime(session.lastConnectedAt)}` : ''}
                    </div>
                  </div>
                </div>
                {!readOnly && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={sessionBusy}
                      onClick={() => void refreshSessionStatus()}
                      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-emerald-600/40 bg-background px-3 text-xs font-medium text-foreground hover:bg-muted/40 disabled:opacity-50 cursor-pointer"
                    >
                      <RefreshCw className={`size-3.5 ${sessionBusy ? 'animate-spin' : ''}`} />
                      Refresh
                    </button>
                    <button
                      type="button"
                      disabled={sessionBusy}
                      onClick={() => void unlinkDevice()}
                      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-destructive/40 bg-destructive/10 px-3 text-xs font-semibold text-destructive hover:bg-destructive/20 disabled:opacity-50 cursor-pointer"
                    >
                      <Unlink className="size-3.5" />
                      Unlink Device
                    </button>
                  </div>
                )}
              </div>

              {/* Quick Live Test */}
              <div className="rounded-lg border border-border bg-background/90 p-3.5 space-y-2.5">
                <div className="text-xs font-semibold text-foreground">
                  Send a Quick Test Message from Your Linked WhatsApp
                </div>
                <div className="grid gap-2 sm:grid-cols-[1fr_1.5fr_auto] items-end">
                  <label className="block space-y-1 text-[11px] font-medium">
                    <span>Recipient WhatsApp Number</span>
                    <input
                      disabled={readOnly}
                      value={testPhone}
                      onChange={(e) => setTestPhone(e.target.value)}
                      placeholder="0556804408"
                      className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs font-mono"
                    />
                  </label>
                  <label className="block space-y-1 text-[11px] font-medium">
                    <span>Test Message</span>
                    <input
                      disabled={readOnly}
                      value={testMessage}
                      onChange={(e) => setTestMessage(e.target.value)}
                      placeholder={`Test WhatsApp from ${business.name}`}
                      className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                    />
                  </label>
                  {!readOnly && (
                    <button
                      type="button"
                      disabled={testingWa}
                      onClick={() => void runWhatsappTest('web_qr')}
                      className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                    >
                      <Send className="size-3.5" />
                      {testingWa ? 'Sending...' : 'Test Send'}
                    </button>
                  )}
                </div>
                {testResult && (
                  <div
                    className={`rounded border p-2.5 text-[11px] ${
                      testResult.ok
                        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                        : 'border-destructive/40 bg-destructive/10 text-destructive'
                    }`}
                  >
                    <strong>{testResult.ok ? 'Delivered' : 'Test Failed'}</strong> — {testResult.detail}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex rounded-lg border border-border bg-background p-1 text-xs">
                  <button
                    type="button"
                    onClick={() => setLinkMethod('qr')}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium cursor-pointer transition-colors ${
                      linkMethod === 'qr'
                        ? 'bg-emerald-600 text-white'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <QrCode className="size-3.5" />
                    Scan QR Code (Desktop / 2nd Phone)
                  </button>
                  <button
                    type="button"
                    onClick={() => setLinkMethod('code')}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium cursor-pointer transition-colors ${
                      linkMethod === 'code'
                        ? 'bg-emerald-600 text-white'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <Smartphone className="size-3.5" />
                    8-Digit Pairing Code (Same Phone)
                  </button>
                </div>

                {!readOnly && session?.hasSavedAuth && session.state === 'disconnected' && (
                  <button
                    type="button"
                    disabled={sessionBusy}
                    onClick={() => void startQrLink(false)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md border border-emerald-600/40 bg-emerald-500/10 px-3 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw className={`size-3.5 ${sessionBusy ? 'animate-spin' : ''}`} />
                    Reconnect Saved Device
                  </button>
                )}
              </div>

              {session?.lastError && (
                <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                  {session.lastError}
                </div>
              )}

              {linkMethod === 'qr' ? (
                <div className="grid gap-4 sm:grid-cols-[auto_1fr] items-center">
                  <div className="mx-auto sm:mx-0 flex flex-col items-center justify-center rounded-xl border border-border bg-white p-3 w-full max-w-[240px] sm:w-[220px] min-h-[220px]">
                    {session?.qrCodeDataUrl ? (
                      <img
                        src={session.qrCodeDataUrl}
                        alt="WhatsApp Link QR Code"
                        className="size-48 object-contain"
                      />
                    ) : (
                      <div className="flex flex-col items-center gap-2 text-center text-slate-600 px-3">
                        <QrCode className="size-10 text-emerald-600 opacity-80" />
                        <span className="text-xs font-medium">
                          {session?.state === 'connecting' || sessionBusy
                            ? 'Generating QR Code...'
                            : 'Click "Generate QR Code" to link your WhatsApp'}
                        </span>
                      </div>
                    )}
                  </div>
                  <div className="space-y-3 text-xs">
                    <div className="font-semibold text-foreground text-sm">
                      How to Link with QR Code:
                    </div>
                    <ol className="list-decimal pl-4 space-y-1 text-muted-foreground">
                      <li>Click <strong>Generate QR Code</strong> below.</li>
                      <li>Open <strong>WhatsApp</strong> on your phone and tap <strong>Menu (⋮) / Settings</strong>.</li>
                      <li>Tap <strong>Linked Devices → Link a Device</strong>.</li>
                      <li>Point your phone camera at the QR code on the left.</li>
                    </ol>
                    {!readOnly && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          disabled={sessionBusy}
                          onClick={() => void startQrLink(true)}
                          className="inline-flex h-9 items-center gap-1.5 rounded-md bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                        >
                          <QrCode className="size-3.5" />
                          {sessionBusy
                            ? 'Generating...'
                            : session?.qrCodeDataUrl
                              ? 'Refresh QR Code'
                              : 'Generate QR Code'}
                        </button>
                        {(session?.state === 'qr' || session?.state === 'connecting') && (
                          <button
                            type="button"
                            disabled={sessionBusy}
                            onClick={() => void refreshSessionStatus()}
                            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium hover:bg-muted/40 disabled:opacity-50 cursor-pointer"
                          >
                            <RefreshCw className={`size-3.5 ${sessionBusy ? 'animate-spin' : ''}`} />
                            Check Connection
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-3 text-xs">
                  <div className="font-semibold text-foreground text-sm">
                    Link Without Scanning QR (Best if you are using this app on your phone)
                  </div>
                  <div className="flex flex-wrap items-end gap-2">
                    <label className="block space-y-1 w-full flex-1 sm:min-w-[200px]">
                      <span className="text-[11px] font-medium text-foreground">
                        Your WhatsApp Phone Number (e.g. 0551234567 or 233551234567)
                      </span>
                      <input
                        disabled={readOnly}
                        value={pairPhone}
                        onChange={(e) => setPairPhone(e.target.value)}
                        placeholder="0551234567"
                        className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs font-mono"
                      />
                    </label>
                    {!readOnly && (
                      <button
                        type="button"
                        disabled={sessionBusy}
                        onClick={() => void startPairingCodeLink()}
                        className="inline-flex h-9 items-center gap-1.5 rounded-md bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                      >
                        <Smartphone className="size-3.5" />
                        {sessionBusy ? 'Requesting Code...' : 'Get 8-Digit Code'}
                      </button>
                    )}
                  </div>

                  {session?.pairingCode && (
                    <div className="rounded-xl border-2 border-emerald-500/40 bg-emerald-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                          Your WhatsApp Pairing Code
                        </div>
                        <div className="font-mono text-2xl font-bold tracking-widest text-foreground">
                          {session.pairingCode}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void copyPairingCode(session.pairingCode!)}
                        className="inline-flex h-9 items-center gap-1.5 rounded-md border border-emerald-600/40 bg-background px-3 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 cursor-pointer"
                      >
                        <Copy className="size-3.5" />
                        Copy Code
                      </button>
                    </div>
                  )}

                  <ol className="list-decimal pl-4 space-y-1 text-muted-foreground">
                    <li>Enter your WhatsApp phone number above and click <strong>Get 8-Digit Code</strong>.</li>
                    <li>Open <strong>WhatsApp</strong> on your phone → <strong>Linked Devices → Link a Device</strong>.</li>
                    <li>Tap <strong>&ldquo;Link with phone number instead&rdquo;</strong> at the bottom and enter the code.</li>
                  </ol>
                </div>
              )}
            </div>
          )}
        </div>
      ) : form.mode === 'cloud_api' ? (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-foreground">Business WhatsApp Phone</span>
              <input
                disabled={readOnly}
                value={form.businessPhone || ''}
                onChange={(e) => setForm({ ...form, businessPhone: e.target.value })}
                placeholder="e.g. 0551234567"
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs font-mono"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-foreground">Meta Phone Number ID</span>
              <input
                disabled={readOnly}
                value={form.phoneNumberId || ''}
                onChange={(e) => setForm({ ...form, phoneNumberId: e.target.value })}
                placeholder="e.g. 109876543210123"
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs font-mono"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-foreground">
                WhatsApp Business Account ID (WABA ID)
              </span>
              <input
                disabled={readOnly}
                value={form.wabaId || ''}
                onChange={(e) => setForm({ ...form, wabaId: e.target.value })}
                placeholder="Optional reference ID"
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs font-mono"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-foreground">Permanent Access Token</span>
                {form.hasAccessToken && (
                  <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-300">
                    Saved ({form.accessTokenMasked})
                  </span>
                )}
              </div>
              <div className="relative flex items-center">
                <input
                  disabled={readOnly}
                  type={showToken ? 'text' : 'password'}
                  autoComplete="off"
                  value={tokenInput}
                  onChange={(e) => {
                    const v = e.target.value;
                    setTokenInput(v);
                    if (v.trim() && !form.enabled) {
                      setForm((prev) => ({ ...prev, enabled: true }));
                    }
                  }}
                  placeholder={
                    form.hasAccessToken ? 'Enter new token to replace...' : 'Paste Meta Graph API token'
                  }
                  className="h-9 w-full rounded-md border border-input bg-background pl-3 pr-9 font-mono text-xs"
                />
                <button
                  type="button"
                  onClick={() => setShowToken((s) => !s)}
                  aria-label={showToken ? 'Hide token' : 'Show token'}
                  className="absolute right-2 p-1 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  {showToken ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                </button>
              </div>
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block space-y-1 text-xs sm:col-span-2">
              <span className="font-medium text-foreground">
                Default Approved Template Name (optional)
              </span>
              <input
                disabled={readOnly}
                value={form.defaultTemplateName || ''}
                onChange={(e) => setForm({ ...form, defaultTemplateName: e.target.value })}
                placeholder="Blank = direct text (24h window), or e.g. hello_world / promo_update"
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs font-mono"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-foreground">Template Language</span>
              <input
                disabled={readOnly}
                value={form.defaultTemplateLang || 'en'}
                onChange={(e) => setForm({ ...form, defaultTemplateLang: e.target.value })}
                placeholder="en"
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs font-mono"
              />
            </label>
          </div>

          {/* Test Cloud API */}
          <div className="rounded-lg border border-border bg-muted/20 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold">Test WhatsApp Cloud API</div>
                <div className="text-[11px] text-muted-foreground">
                  Send a live test WhatsApp message to confirm Phone Number ID &amp; Access Token.
                </div>
              </div>
              {form.lastTestedAt && (
                <span className="text-[10px] text-muted-foreground">
                  Last tested: {formatDateTime(form.lastTestedAt)} · {form.lastTestStatus}
                </span>
              )}
            </div>
            <div className="grid gap-2 sm:grid-cols-[1fr_1.5fr_auto] items-end">
              <label className="block space-y-1 text-[11px] font-medium">
                <span>Test WhatsApp Phone</span>
                <input
                  disabled={readOnly}
                  value={testPhone}
                  onChange={(e) => setTestPhone(e.target.value)}
                  placeholder="0556804408"
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs font-mono"
                />
              </label>
              <label className="block space-y-1 text-[11px] font-medium">
                <span>Test Message</span>
                <input
                  disabled={readOnly}
                  value={testMessage}
                  onChange={(e) => setTestMessage(e.target.value)}
                  placeholder={`Test WhatsApp from ${business.name}`}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                />
              </label>
              {!readOnly && (
                <button
                  type="button"
                  disabled={testingWa}
                  onClick={() => void runWhatsappTest('cloud_api')}
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md border border-emerald-600/40 bg-emerald-500/10 px-3 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50 cursor-pointer"
                >
                  <Send className="size-3.5" />
                  {testingWa ? 'Testing...' : 'Test WhatsApp'}
                </button>
              )}
            </div>
            {testResult && (
              <div
                className={`rounded border p-2.5 text-[11px] ${
                  testResult.ok
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                    : 'border-destructive/40 bg-destructive/10 text-destructive'
                }`}
              >
                <strong>{testResult.ok ? 'WhatsApp Connected' : 'Test Failed'}</strong>
                {testResult.messageId ? ` · ID: ${testResult.messageId}` : ''} — {testResult.detail}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-foreground">Default WhatsApp Group Name</span>
              <input
                disabled={readOnly}
                value={form.broadcastListName || ''}
                onChange={(e) => setForm({ ...form, broadcastListName: e.target.value })}
                placeholder="e.g. Valued Customers Group"
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-foreground">
                Default WhatsApp Group / Channel Link (optional)
              </span>
              <input
                disabled={readOnly}
                value={form.linkedBroadcastUrl || ''}
                onChange={(e) => setForm({ ...form, linkedBroadcastUrl: e.target.value })}
                placeholder="https://chat.whatsapp.com/..."
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs font-mono"
              />
            </label>
          </div>
        </div>
      )}

      {/* Saved Contact Groups Directory */}
      <div className="rounded-lg border border-border bg-muted/20 p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-xs font-semibold flex items-center gap-1.5">
              <Link2 className="size-3.5 text-emerald-600" />
              Saved WhatsApp Contact Groups ({form.broadcastLists?.length || 0})
            </div>
            <div className="text-[11px] text-muted-foreground">
              Save named customer contact groups so you can reload or message them in 1 click.
            </div>
          </div>
        </div>

        {!readOnly && (
          <div className="grid gap-2 sm:grid-cols-[1.2fr_140px_1.4fr_auto] items-end">
            <input
              value={newListName}
              onChange={(e) => setNewListName(e.target.value)}
              placeholder="Group name (e.g. Weekly Customers)"
              className="h-9 rounded-md border border-input bg-background px-2.5 text-xs"
            />
            <select
              value={newListGroup}
              onChange={(e) =>
                setNewListGroup(e.target.value as BulkSmsAudienceGroup | 'all')
              }
              className="h-9 rounded-md border border-input bg-background px-2 text-xs"
            >
              <option value="customers">Customers</option>
              <option value="debtors">Debtors</option>
              <option value="suppliers">Suppliers</option>
              <option value="employees">Employees</option>
              <option value="all">All Groups</option>
            </select>
            <input
              value={newListUrl}
              onChange={(e) => setNewListUrl(e.target.value)}
              placeholder="Optional https://chat.whatsapp.com/..."
              className="h-9 rounded-md border border-input bg-background px-2.5 text-xs font-mono"
            />
            <button
              type="button"
              disabled={groupBusy}
              onClick={() => void addBroadcastList()}
              className="inline-flex h-9 items-center gap-1 rounded-md border border-emerald-600/40 bg-emerald-500/10 px-3 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50 cursor-pointer"
            >
              <Plus className="size-3.5" />
              {groupBusy ? 'Saving...' : 'Save & Link'}
            </button>
          </div>
        )}

        {(form.broadcastLists || []).length > 0 && (
          <div className="divide-y divide-border rounded-md border border-border bg-background">
            {(form.broadcastLists || []).map((item) => {
              const safeHref = safeExternalUrl(item.inviteUrl);
              const savedCount = item.contacts?.length || item.contactCount || 0;
              return (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                >
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="font-semibold text-foreground">{item.name}</span>
                    <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] capitalize text-muted-foreground">
                      {item.audienceGroup || 'all'}
                    </span>
                    {savedCount > 0 && (
                      <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                        {savedCount} contact{savedCount === 1 ? '' : 's'} saved
                      </span>
                    )}
                    {safeHref && (
                      <a
                        href={safeHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 hover:underline truncate max-w-[260px]"
                      >
                        {safeHref}
                        <ExternalLink className="size-2.5 shrink-0" />
                      </a>
                    )}
                  </div>
                  {!readOnly && (
                    <button
                      type="button"
                      disabled={groupBusy}
                      onClick={() => void removeBroadcastList(item.id)}
                      className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive disabled:opacity-50 cursor-pointer"
                      aria-label={`Remove ${item.name}`}
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {!readOnly && form.mode !== 'web_qr' && (
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="submit"
            disabled={saving}
            className="min-h-[40px] rounded-md bg-emerald-600 px-5 text-sm font-medium text-white hover:bg-emerald-700 cursor-pointer disabled:opacity-50"
          >
            {saving ? 'Saving WhatsApp Link...' : 'Save WhatsApp Link Settings'}
          </button>
        </div>
      )}
    </form>
  );
}

