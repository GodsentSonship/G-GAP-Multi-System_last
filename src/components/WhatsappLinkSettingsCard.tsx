import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Link2,
  MessageCircle,
  Plus,
  Send,
  Trash2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { formatDateTime, safeExternalUrl } from '../lib/format';
import type {
  BulkSmsAudienceGroup,
  Business,
  BusinessWhatsappSettings,
  WhatsAppBroadcastGroupLink,
} from '../types/ggap';
import { StatusLabel } from './UiPrimitives';

interface WhatsappLinkSettingsCardProps {
  business: Business;
  readOnly?: boolean;
  onSaved?: () => void;
}

export function WhatsappLinkSettingsCard({
  business,
  readOnly = false,
  onSaved,
}: WhatsappLinkSettingsCardProps) {
  const { refreshWorkspace, toast } = useApp();

  const buildDefaults = (): BusinessWhatsappSettings => ({
    enabled: business.whatsappSettings?.enabled ?? false,
    mode: business.whatsappSettings?.mode ?? 'cloud_api',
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
    lastTestedAt: business.whatsappSettings?.lastTestedAt,
    lastTestStatus: business.whatsappSettings?.lastTestStatus,
  });

  const [form, setForm] = useState<BusinessWhatsappSettings>(buildDefaults);
  const [tokenInput, setTokenInput] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [saving, setSaving] = useState(false);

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

  useEffect(() => {
    setForm(buildDefaults());
    setTokenInput('');
    setTestPhone(business.whatsappSettings?.businessPhone || business.phone || '');
    setTestResult(null);
  }, [business.id, business.whatsappSettings]);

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
  const isListLinked =
    form.enabled &&
    !isCloudLinked &&
    hasBroadcastLinks;
  const [groupBusy, setGroupBusy] = useState(false);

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
        mode: isCloudLinked ? 'cloud_api' : 'broadcast_list',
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
      };
      if (tokenInput.trim()) {
        payload.accessToken = tokenInput.trim();
      }
      await api.updateBusiness(business.id, { whatsappSettings: payload });
      setTokenInput('');
      await refreshWorkspace({ silent: true });
      toast('WhatsApp link & broadcast settings saved.');
      onSaved?.();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  }

  async function runWhatsappTest() {
    if (!testPhone.trim()) {
      toast('Enter a WhatsApp phone number to test.', 'error');
      return;
    }
    setTestingWa(true);
    setTestResult(null);
    try {
      const res = await api.testBusinessWhatsapp(business.id, {
        phone: testPhone.trim(),
        message:
          testMessage.trim() ||
          `Test WhatsApp message from ${business.name}. Your WhatsApp Cloud API link is working!`,
        phoneNumberId: form.phoneNumberId?.trim() || undefined,
        accessToken: tokenInput.trim() || undefined,
        templateName: form.defaultTemplateName?.trim() || undefined,
        templateLang: form.defaultTemplateLang?.trim() || undefined,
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
              WhatsApp Business &amp; Broadcast Link
            </h2>
            <p className="text-xs text-muted-foreground">
              Link WhatsApp Business Cloud API for 1-click bulk sending, or link your WhatsApp Broadcast Lists &amp; Groups.
            </p>
          </div>
        </div>
        <StatusLabel
          status={isCloudLinked || isListLinked ? 'active' : form.enabled ? 'pending' : 'inactive'}
          label={
            isCloudLinked
              ? 'Cloud API Linked'
              : isListLinked
                ? 'Broadcast Group Linked'
                : form.enabled
                  ? 'Incomplete Setup'
                  : 'Not Linked'
          }
        />
      </div>

      <label className="flex items-center justify-between rounded-lg border border-border bg-muted/30 p-3.5 cursor-pointer">
        <div>
          <div className="text-sm font-semibold">Enable Linked WhatsApp Integration</div>
          <div className="text-xs text-muted-foreground">
            Connect {business.name} with WhatsApp for bulk customer messaging in Message Center.
          </div>
        </div>
        <input
          disabled={readOnly}
          type="checkbox"
          checked={form.enabled}
          onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
          className="size-4 accent-emerald-600"
        />
      </label>

      {/* Mode Selection */}
      <div className="grid gap-3 sm:grid-cols-2">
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
              1. WhatsApp Business Cloud API (Recommended)
            </span>
            {form.mode === 'cloud_api' && (
              <CheckCircle2 className="size-4 text-emerald-600 shrink-0" />
            )}
          </div>
          <p className="text-[11px] text-muted-foreground">
            True 1-click bulk sending directly from this app to all selected customers using Meta Cloud API. Tracks Sent vs Unsent automatically.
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
              2. Linked WhatsApp Broadcast List / Group
            </span>
            {form.mode === 'broadcast_list' && (
              <CheckCircle2 className="size-4 text-emerald-600 shrink-0" />
            )}
          </div>
          <p className="text-[11px] text-muted-foreground">
            Link your phone&apos;s WhatsApp Broadcast List or Group URL. Exports matching customer contacts (.vcf), copies the message, and tracks follow-ups.
          </p>
        </button>
      </div>

      {form.mode === 'cloud_api' ? (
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
          <p className="text-[11px] text-muted-foreground">
            Meta requires an approved template (with 1 body variable <code className="font-mono">{'{{1}}'}</code> for your custom text, or <code className="font-mono">hello_world</code> to test) when messaging customers who have not chatted with your business in the past 24 hours.
          </p>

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
                  onClick={() => void runWhatsappTest()}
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
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-[11px] text-amber-900 dark:text-amber-200">
            Standard WhatsApp mobile/desktop Broadcast Lists cannot be triggered automatically by external websites. Linking your Broadcast List or Group below lets Message Center open your WhatsApp link, copy the broadcast message, and export a <strong>.vcf</strong> contact file for selected customers in one place. For 1-click automatic bulk sending without manual steps, choose <strong>WhatsApp Business Cloud API</strong> above.
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-foreground">Default WhatsApp Broadcast Name</span>
              <input
                disabled={readOnly}
                value={form.broadcastListName || ''}
                onChange={(e) => setForm({ ...form, broadcastListName: e.target.value })}
                placeholder="e.g. Valued Customers Broadcast"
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

      {/* Linked Broadcast Lists & Groups Directory (available in both modes) */}
      <div className="rounded-lg border border-border bg-muted/20 p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-xs font-semibold flex items-center gap-1.5">
              <Link2 className="size-3.5 text-emerald-600" />
              Linked WhatsApp Broadcast Lists &amp; Groups ({form.broadcastLists?.length || 0})
            </div>
            <div className="text-[11px] text-muted-foreground">
              Save named WhatsApp Broadcast Lists or Group/Channel links so you can pick them when broadcasting.
            </div>
          </div>
        </div>

        {!readOnly && (
          <div className="grid gap-2 sm:grid-cols-[1.2fr_140px_1.4fr_auto] items-end">
            <input
              value={newListName}
              onChange={(e) => setNewListName(e.target.value)}
              placeholder="Broadcast name (e.g. Weekly Customers)"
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

      {!readOnly && (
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
