import React, { useEffect, useState } from 'react';
import { Clock, Copy, KeyRound, Play, RefreshCw, ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { formatDateTime } from '../lib/format';
import type { Business, BusinessClockTimerSettings, Employee } from '../types/ggap';

interface ClockTimerSettingsPanelProps {
  business: Business;
  employees?: Employee[];
  readOnly?: boolean;
}

function addMinutesToTime(hhmm: string, mins: number): string {
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(hhmm.trim());
  if (!m) return '08:15';
  const total = Number(m[1]) * 60 + Number(m[2]) + Math.max(0, mins);
  const wrapped = ((total % (24 * 60)) + 24 * 60) % (24 * 60);
  const hh = String(Math.floor(wrapped / 60)).padStart(2, '0');
  const mm = String(wrapped % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function ClockTimerSettingsPanel({
  business,
  employees = [],
  readOnly = false,
}: ClockTimerSettingsPanelProps) {
  const { refreshWorkspace, toast } = useApp();
  const saved = business.clockTimerSettings;

  const [form, setForm] = useState<BusinessClockTimerSettings>({
    enabled: saved?.enabled ?? false,
    provider: saved?.provider ?? 'zkteco',
    deviceName: saved?.deviceName || 'Main Entrance Clock Timer',
    deviceUrl: saved?.deviceUrl || '',
    workStartTime: saved?.workStartTime || '08:00',
    workEndTime: saved?.workEndTime || '17:00',
    graceMinutes: saved?.graceMinutes ?? 15,
  });
  const [saving, setSaving] = useState(false);
  const [generatingToken, setGeneratingToken] = useState(false);
  const [newToken, setNewToken] = useState<string>('');
  const [testEmployeeId, setTestEmployeeId] = useState<string>(employees[0]?.id || '');
  const [testEvent, setTestEvent] = useState<'auto' | 'in' | 'out'>('auto');
  const [testTime, setTestTime] = useState<string>('');
  const [testingPunch, setTestingPunch] = useState(false);

  useEffect(() => {
    setForm({
      enabled: business.clockTimerSettings?.enabled ?? false,
      provider: business.clockTimerSettings?.provider ?? 'zkteco',
      deviceName: business.clockTimerSettings?.deviceName || 'Main Entrance Clock Timer',
      deviceUrl: business.clockTimerSettings?.deviceUrl || '',
      workStartTime: business.clockTimerSettings?.workStartTime || '08:00',
      workEndTime: business.clockTimerSettings?.workEndTime || '17:00',
      graceMinutes: business.clockTimerSettings?.graceMinutes ?? 15,
    });
  }, [business.id, business.clockTimerSettings]);

  const resolvedTestEmpId = employees.some((e) => e.id === testEmployeeId)
    ? testEmployeeId
    : employees[0]?.id || '';

  const origin =
    typeof window !== 'undefined' ? window.location.origin : '';
  const webhookUrl = origin ? `${origin}/api/clock-timer/punch` : '/api/clock-timer/punch';
  const admsUrl = newToken
    ? `${origin}/iclock/cdata?token=${newToken}`
    : `${origin}/iclock/cdata?token=<YOUR_CLOCK_TOKEN>`;

  const lateCutoff = addMinutesToTime(form.workStartTime, Number(form.graceMinutes || 0));

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await api.updateBusiness(business.id, {
        clockTimerSettings: {
          enabled: form.enabled,
          provider: form.provider,
          deviceName: form.deviceName,
          deviceUrl: form.deviceUrl,
          workStartTime: form.workStartTime,
          workEndTime: form.workEndTime,
          graceMinutes: Number(form.graceMinutes || 0),
        },
      });
      await refreshWorkspace();
      toast('Clock timer settings saved.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleGenerateToken() {
    setGeneratingToken(true);
    try {
      const res = await api.generateClockTimerToken(business.id);
      setNewToken(res.token);
      await refreshWorkspace();
      toast('Clock timer API token generated. Copy and paste it into your clock device.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setGeneratingToken(false);
    }
  }

  async function handleTestPunch() {
    if (!resolvedTestEmpId) {
      toast('Add an active employee first before testing a clock punch.', 'error');
      return;
    }
    setTestingPunch(true);
    try {
      const res = await api.punchAttendance({
        businessId: business.id,
        employeeId: resolvedTestEmpId,
        event: testEvent,
        time: testTime.trim() || undefined,
        deviceId: form.deviceName || 'Clock Timer Test',
      });
      await refreshWorkspace();
      const outNote = res.record.checkOut
        ? ` · Out: ${res.record.checkOut}${
            res.record.hoursWorked !== undefined ? ` (${res.record.hoursWorked} hrs)` : ''
          }`
        : '';
      toast(
        `${res.record.employeeName}: ${res.action.replace(/_/g, ' ')} — In: ${res.record.checkIn}${outNote} (${res.record.status.toUpperCase()})`
      );
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setTestingPunch(false);
    }
  }

  return (
    <div className="max-w-3xl space-y-5">
      <form onSubmit={handleSave} className="rounded-xl border border-border bg-card p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
          <div className="flex items-start gap-3">
            <div className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
              <Clock className="size-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold">Clock Timer &amp; Biometric Attendance Link</h2>
              <p className="text-xs text-muted-foreground">
                Link an office time clock or biometric terminal so every employee clock-in records directly into HR Attendance and calculates Days Worked &amp; Days Late on payslips.
              </p>
            </div>
          </div>
          <label className="inline-flex items-center gap-2 rounded-md border border-border bg-muted/30 px-3 py-1.5 text-xs font-semibold cursor-pointer">
            <input
              type="checkbox"
              disabled={readOnly}
              checked={form.enabled}
              onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
              className="size-4 accent-primary"
            />
            <span>{form.enabled ? 'Clock Link Enabled' : 'Enable Clock Link'}</span>
          </label>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1 text-xs font-medium">
            <span>Clock Timer Type / Bridge</span>
            <select
              disabled={readOnly}
              value={form.provider}
              onChange={(e) =>
                setForm({
                  ...form,
                  provider: e.target.value as BusinessClockTimerSettings['provider'],
                })
              }
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="zkteco">ZKTeco / Biometric Bridge</option>
              <option value="hikvision">Hikvision Access / Time Clock</option>
              <option value="rfid">RFID / Proximity Card Reader</option>
              <option value="kiosk">Office Tablet / Kiosk Clock</option>
              <option value="webhook">Custom REST / Webhook Bridge</option>
            </select>
          </label>
          <label className="block space-y-1 text-xs font-medium">
            <span>Device / Terminal Name</span>
            <input
              disabled={readOnly}
              value={form.deviceName}
              onChange={(e) => setForm({ ...form, deviceName: e.target.value })}
              placeholder="e.g. Main Entrance Clock Timer"
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            />
          </label>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <label className="block space-y-1 text-xs font-medium">
            <span>Official Start Time</span>
            <input
              type="time"
              disabled={readOnly}
              value={form.workStartTime}
              onChange={(e) => setForm({ ...form, workStartTime: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-mono"
            />
          </label>
          <label className="block space-y-1 text-xs font-medium">
            <span>Closing Time</span>
            <input
              type="time"
              disabled={readOnly}
              value={form.workEndTime}
              onChange={(e) => setForm({ ...form, workEndTime: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-mono"
            />
          </label>
          <label className="block space-y-1 text-xs font-medium">
            <span>Late Grace Period (minutes)</span>
            <input
              type="number"
              min="0"
              max="180"
              disabled={readOnly}
              value={form.graceMinutes}
              onChange={(e) => setForm({ ...form, graceMinutes: Number(e.target.value || 0) })}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums"
            />
          </label>
        </div>

        <div className="rounded-lg border border-border bg-muted/30 px-3.5 py-2.5 text-xs text-muted-foreground space-y-1">
          <div>
            <strong>Thumbprint Auto-Tracking (In &amp; Out):</strong> 1st thumb scan of the day records{' '}
            <strong className="text-foreground">Reporting Time IN</strong>; 2nd thumb scan records{' '}
            <strong className="text-foreground">Time OUT</strong> and calculates total hours worked.
          </div>
          <div>
            Arrival Rule: Clock-ins up to <span className="font-mono font-semibold text-foreground">{lateCutoff}</span> count as{' '}
            <span className="font-semibold text-emerald-700 dark:text-emerald-300">Present</span>. Clock-ins after{' '}
            <span className="font-mono font-semibold text-foreground">{lateCutoff}</span> are automatically flagged{' '}
            <span className="font-semibold text-amber-700 dark:text-amber-300">Late</span> and totaled on each employee&apos;s payslip.
          </div>
        </div>

        <label className="block space-y-1 text-xs font-medium">
          <span>External Device / Bridge URL (optional reference)</span>
          <input
            type="url"
            disabled={readOnly}
            value={form.deviceUrl || ''}
            onChange={(e) => setForm({ ...form, deviceUrl: e.target.value })}
            placeholder="https://clock-bridge.yourcompany.com"
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-mono"
          />
        </label>

        {!readOnly && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="submit"
              disabled={saving}
              className="min-h-[40px] rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Clock Timer Settings'}
            </button>
            {saved?.lastSyncAt && (
              <span className="text-xs text-muted-foreground">
                Last punch: <strong>{formatDateTime(saved.lastSyncAt)}</strong>
                {saved.lastEventDetail ? ` · ${saved.lastEventDetail}` : ''}
              </span>
            )}
          </div>
        )}
      </form>

      {/* Webhook & Token Credentials Card */}
      <div className="rounded-xl border border-border bg-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="size-4 text-primary" />
            <h3 className="text-sm font-semibold">Clock Timer Webhook Connection</h3>
          </div>
          {!readOnly && (
            <button
              type="button"
              disabled={generatingToken}
              onClick={() => void handleGenerateToken()}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-semibold text-foreground hover:bg-secondary cursor-pointer disabled:opacity-50"
            >
              {saved?.hasWebhookToken ? (
                <>
                  <RefreshCw className="size-3.5" />
                  Rotate Clock Token
                </>
              ) : (
                <>
                  <KeyRound className="size-3.5" />
                  Generate Clock Token
                </>
              )}
            </button>
          )}
        </div>

        <div className="space-y-3 text-xs">
          <div className="space-y-1.5">
            <div className="font-medium text-muted-foreground">REST / Bridge Webhook URL (POST)</div>
            <div className="flex flex-wrap items-center gap-2">
              <code className="flex-1 min-w-0 truncate rounded-md border border-border bg-muted/40 px-3 py-2 font-mono text-xs text-foreground">
                {webhookUrl}
              </code>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(webhookUrl);
                  toast('Clock webhook URL copied!');
                }}
                className="inline-flex h-9 items-center gap-1 rounded-md border border-border px-3 text-xs font-medium hover:bg-secondary cursor-pointer"
              >
                <Copy className="size-3.5" />
                Copy URL
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="font-medium text-muted-foreground">ZKTeco / Biometric Device Push URL (ADMS / iClock)</div>
            <div className="flex flex-wrap items-center gap-2">
              <code className="flex-1 min-w-0 truncate rounded-md border border-border bg-muted/40 px-3 py-2 font-mono text-xs text-foreground">
                {admsUrl}
              </code>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(admsUrl);
                  toast('Biometric push URL copied!');
                }}
                className="inline-flex h-9 items-center gap-1 rounded-md border border-border px-3 text-xs font-medium hover:bg-secondary cursor-pointer"
              >
                <Copy className="size-3.5" />
                Copy Push URL
              </button>
            </div>
          </div>
        </div>

        {newToken ? (
          <div className="rounded-lg border border-emerald-600/40 bg-emerald-500/10 p-3.5 space-y-2 text-xs">
            <div className="font-semibold text-emerald-900 dark:text-emerald-200">
              New Clock Timer Token (copy now — shown once for security)
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <code className="flex-1 min-w-0 break-all rounded border border-emerald-600/30 bg-background px-2.5 py-1.5 font-mono text-xs">
                {newToken}
              </code>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(newToken);
                  toast('Clock timer token copied!');
                }}
                className="inline-flex h-8 items-center gap-1 rounded bg-emerald-700 px-3 text-xs font-medium text-white hover:bg-emerald-800 cursor-pointer"
              >
                <Copy className="size-3" />
                Copy Token
              </button>
            </div>
          </div>
        ) : (
          <div className="text-xs text-muted-foreground">
            Token status:{' '}
            {saved?.hasWebhookToken ? (
              <span className="font-mono font-semibold text-foreground">
                Configured ({saved.webhookTokenMasked || 'Active'})
              </span>
            ) : (
              <span className="text-amber-700 dark:text-amber-300 font-medium">
                Not generated yet — click Generate Clock Token above
              </span>
            )}
          </div>
        )}

        <div className="rounded-lg border border-border bg-muted/25 p-3 text-[11px] font-mono text-muted-foreground space-y-1">
          <div className="font-sans font-semibold text-foreground">
            Sample JSON payload (auto records Time In on 1st scan &amp; Time Out on 2nd scan)
          </div>
          <div>Header: x-clock-token: &lt;YOUR_CLOCK_TOKEN&gt;</div>
          <div>
            Body: &#123; &quot;clockPin&quot;: &quot;1001&quot;, &quot;event&quot;: &quot;auto&quot; &#125;
          </div>
        </div>
      </div>

      {/* Test Live Punch Card */}
      {!readOnly && employees.length > 0 && (
        <div className="rounded-xl border border-border bg-card p-5 space-y-3">
          <div className="text-sm font-semibold">Test Biometric Clock-In &amp; Clock-Out Punch</div>
          <p className="text-xs text-muted-foreground">
            Simulate placing a thumb on the clock device: first punch records Reporting Time IN, second punch records Time OUT.
          </p>
          <div className="grid gap-3 sm:grid-cols-5 items-end">
            <label className="block space-y-1 text-xs font-medium sm:col-span-2">
              <span>Employee</span>
              <select
                value={resolvedTestEmpId}
                onChange={(e) => setTestEmployeeId(e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
              >
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.fullName} ({emp.clockPin || emp.staffNumber})
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1 text-xs font-medium">
              <span>Punch Mode</span>
              <select
                value={testEvent}
                onChange={(e) => setTestEvent(e.target.value as 'auto' | 'in' | 'out')}
                className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
              >
                <option value="auto">Auto (In then Out)</option>
                <option value="in">Force Clock In</option>
                <option value="out">Force Clock Out</option>
              </select>
            </label>
            <label className="block space-y-1 text-xs font-medium">
              <span>Test Time (optional)</span>
              <input
                type="time"
                value={testTime}
                onChange={(e) => setTestTime(e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs font-mono"
              />
            </label>
            <button
              type="button"
              disabled={testingPunch}
              onClick={() => void handleTestPunch()}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:opacity-90 cursor-pointer disabled:opacity-50"
            >
              <Play className="size-3.5" />
              {testingPunch
                ? 'Recording...'
                : testEvent === 'out'
                ? 'Test Clock-Out'
                : testEvent === 'in'
                ? 'Test Clock-In'
                : 'Test Auto Punch'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
