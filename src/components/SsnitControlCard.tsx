import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Lock,
  PauseCircle,
  PlayCircle,
  Save,
  Settings2,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';

interface SsnitControlCardProps {
  businessId: string;
  compact?: boolean;
}

export function SsnitControlCard({ businessId, compact = false }: SsnitControlCardProps) {
  const { user, workspace, refreshWorkspace, toast } = useApp();
  const isCeo = user?.role === 'ceo';
  const biz = (workspace?.businesses || []).find((b) => b.id === businessId);
  const ts = biz?.taxSettings;

  const isEnabled = ts?.ssnitEnabled !== false;
  const [editing, setEditing] = useState(false);
  const [regNo, setRegNo] = useState(ts?.ssnitRegistrationNumber || '');
  const [startMonth, setStartMonth] = useState(ts?.ssnitStartMonth || '');
  const [mutedReason, setMutedReason] = useState(
    ts?.ssnitMutedReason || 'Company SSNIT registration is still in progress.'
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setRegNo(ts?.ssnitRegistrationNumber || '');
    setStartMonth(ts?.ssnitStartMonth || '');
    setMutedReason(ts?.ssnitMutedReason || 'Company SSNIT registration is still in progress.');
  }, [businessId, ts?.ssnitRegistrationNumber, ts?.ssnitStartMonth, ts?.ssnitMutedReason]);

  if (!biz) return null;

  async function saveSsnitSettings(nextEnabled: boolean) {
    if (!isCeo || !biz) return;
    setSaving(true);
    try {
      await api.updateBusiness(biz.id, {
        taxSettings: {
          ssnitEnabled: nextEnabled,
          ssnitRegistrationNumber: regNo.trim(),
          ssnitStartMonth: startMonth.trim(),
          ssnitMutedReason: nextEnabled ? '' : mutedReason.trim(),
        },
      });
      await refreshWorkspace();
      setEditing(false);
      toast(
        nextEnabled
          ? `SSNIT payments activated${startMonth ? ` starting ${startMonth}` : ''}. Future payroll runs will deduct 5.5% employee & accrue 13.0% employer SSNIT.`
          : 'SSNIT payments muted until company SSNIT registration is completed. Future payroll runs will deduct GHS 0.00 SSNIT.'
      );
    } catch (err) {
      toast((err as Error).message || 'Could not update SSNIT settings.', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className={`rounded-xl border p-4 space-y-3 ${
        isEnabled
          ? 'border-emerald-500/35 bg-emerald-500/[0.05]'
          : 'border-amber-400/60 bg-amber-50/70 dark:bg-amber-950/25'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-[220px] flex-1">
          <div className="flex flex-wrap items-center gap-2">
            {isEnabled ? (
              <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="size-3.5" />
                SSNIT Active (Registered)
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded bg-amber-500/20 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-amber-900 dark:text-amber-300">
                <PauseCircle className="size-3.5" />
                SSNIT Muted — Pending Registration
              </span>
            )}
            {ts?.ssnitRegistrationNumber && (
              <span className="rounded bg-background/80 border border-border px-2 py-0.5 font-mono text-[10.5px] text-foreground">
                Reg No: {ts.ssnitRegistrationNumber}
              </span>
            )}
            {ts?.ssnitStartMonth && (
              <span className="rounded bg-background/80 border border-border px-2 py-0.5 text-[10.5px] font-semibold text-foreground">
                Starts: {ts.ssnitStartMonth}
              </span>
            )}
          </div>
          <p className="text-xs text-foreground/85 leading-relaxed">
            {isEnabled
              ? `Payroll runs automatically deduct 5.5% employee SSNIT and accrue 13.0% employer SSNIT (18.5% total)${ts?.ssnitStartMonth ? ` for months from ${ts.ssnitStartMonth} onward` : ''}. Probation staff remain exempt. The CEO chooses which month, account, and amount to pay.`
              : `${ts?.ssnitMutedReason || 'SSNIT registration has not been completed yet.'} New payroll runs will NOT deduct SSNIT from staff or accrue employer SSNIT until the CEO completes registration and turns SSNIT back on.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isCeo ? (
            <>
              <button
                type="button"
                onClick={() => setEditing((v) => !v)}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-background px-2.5 text-xs font-medium hover:bg-muted cursor-pointer"
              >
                <Settings2 className="size-3.5" />
                {editing ? 'Hide Options' : 'Configure'}
              </button>
              {isEnabled ? (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void saveSsnitSettings(false)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md bg-amber-600 px-3 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-60 cursor-pointer"
                >
                  <PauseCircle className="size-3.5" />
                  {saving ? 'Updating…' : 'Mute SSNIT'}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    if (!compact) {
                      setEditing(true);
                    } else {
                      void saveSsnitSettings(true);
                    }
                  }}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
                >
                  <PlayCircle className="size-3.5" />
                  {saving ? 'Updating…' : 'Enable SSNIT'}
                </button>
              )}
            </>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-md border border-border bg-background/70 px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
              <Lock className="size-3" />
              CEO controls SSNIT
            </span>
          )}
        </div>
      </div>

      {isCeo && editing && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 border-t border-current/15 pt-3 text-xs">
          <div>
            <label className="mb-1 block font-semibold text-foreground">
              SSNIT Employer Registration No.
            </label>
            <input
              type="text"
              value={regNo}
              onChange={(e) => setRegNo(e.target.value)}
              placeholder="e.g. ER12345678"
              className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs font-mono"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-foreground">
              SSNIT Start Month (Optional)
            </label>
            <input
              type="month"
              value={startMonth}
              onChange={(e) => setStartMonth(e.target.value)}
              className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
            />
            <span className="text-[10.5px] text-muted-foreground block mt-0.5">
              Months before this will skip SSNIT automatically.
            </span>
          </div>
          <div>
            <label className="mb-1 block font-semibold text-foreground">
              Note / Mute Reason
            </label>
            <input
              type="text"
              value={mutedReason}
              onChange={(e) => setMutedReason(e.target.value)}
              placeholder="Pending company SSNIT registration"
              className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
            />
          </div>
          <div className="md:col-span-3 flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
              <ShieldCheck className="size-3.5 text-primary" />
              Changes apply only to <strong>{biz.name}</strong> and are logged in the CEO audit trail.
            </span>
            <div className="flex items-center gap-2">
              {!isEnabled && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void saveSsnitSettings(true)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
                >
                  <PlayCircle className="size-3.5" />
                  Registration Complete — Enable SSNIT
                </button>
              )}
              <button
                type="button"
                disabled={saving}
                onClick={() => void saveSsnitSettings(isEnabled)}
                className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground hover:opacity-95 disabled:opacity-60 cursor-pointer"
              >
                <Save className="size-3.5" />
                {saving ? 'Saving…' : 'Save Settings'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
