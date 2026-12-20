import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, CalendarDays, CheckCircle2, HeartHandshake, Sparkles, Users, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { computeAccountingPeriodState } from '../lib/accountingYear';
import type { Business, BusinessSmsSettings } from '../types/ggap';

interface NewYearGreetingModalProps {
  /** Override business (used when previewing inside Business SMS Settings). */
  business?: Business | null;
  /** Override SMS settings (e.g., unsaved form preview). */
  overrideSettings?: Partial<BusinessSmsSettings> | null;
  /** Force the greeting open even outside the active window or after dismissal. */
  previewMode?: boolean;
  /** Explicit close callback for preview mode. */
  onClose?: () => void;
}

function dismissalStorageKey(userId: string, businessId: string, periodKey: string): string {
  return `ggap_ny_greeting_dismissed_v1:${userId}:${businessId}:${periodKey}`;
}

export function NewYearGreetingModal({
  business,
  overrideSettings,
  previewMode = false,
  onClose,
}: NewYearGreetingModalProps) {
  const { user, activeBusiness, workspace, navigate } = useApp();
  const targetBiz = business ?? activeBusiness ?? workspace?.businesses?.[0] ?? null;

  const period = useMemo(() => {
    if (!targetBiz) return null;
    const settings = overrideSettings
      ? { ...targetBiz.smsSettings, ...overrideSettings }
      : targetBiz.smsSettings;
    return computeAccountingPeriodState(settings);
  }, [targetBiz, overrideSettings]);

  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    if (previewMode) {
      setDismissed(false);
      return;
    }
    if (!user || !targetBiz || !period || !period.isWithinGreetingWindow) {
      setDismissed(true);
      return;
    }
    try {
      const seen = window.localStorage.getItem(
        dismissalStorageKey(user.id, targetBiz.id, period.periodKey)
      );
      setDismissed(seen === '1');
    } catch {
      setDismissed(false);
    }
  }, [previewMode, user, targetBiz, period]);

  if (!targetBiz || !period || !user) return null;
  if (!previewMode && (!period.isWithinGreetingWindow || dismissed)) return null;

  const isCeo = user.role === 'ceo';
  const smsSettings = overrideSettings
    ? { ...targetBiz.smsSettings, ...overrideSettings }
    : targetBiz.smsSettings;
  const alreadyDispatched = Boolean(
    targetBiz.smsSettings?.lastNewYearSmsPeriod === period.periodKey
  );
  const firstName = (user.fullName || 'Team Member').trim().split(/\s+/)[0];

  const handleClose = () => {
    if (!previewMode) {
      try {
        window.localStorage.setItem(
          dismissalStorageKey(user.id, targetBiz.id, period.periodKey),
          '1'
        );
      } catch {
        // Ignore storage errors
      }
      setDismissed(true);
    }
    onClose?.();
  };

  const handleOpenSmsSettings = () => {
    handleClose();
    navigate(`/businesses/${targetBiz.id}?tab=sms`);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-year-greeting-title"
    >
      <div className="relative w-full max-w-2xl overflow-hidden rounded-2xl border border-amber-300/30 bg-card shadow-2xl">
        {/* Celebratory Hero Band */}
        <div className="relative overflow-hidden bg-gradient-to-br from-slate-950 via-emerald-950 to-slate-900 px-6 py-8 text-white sm:px-9 sm:py-10">
          {/* Subtle decorative geometric light bursts */}
          <svg
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full opacity-25"
            viewBox="0 0 600 260"
            preserveAspectRatio="xMidYMid slice"
          >
            <defs>
              <radialGradient id="nyGlowGold" cx="85%" cy="15%" r="55%">
                <stop offset="0%" stopColor="#fbbf24" stopOpacity="0.65" />
                <stop offset="100%" stopColor="#fbbf24" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="nyGlowEmerald" cx="15%" cy="90%" r="50%">
                <stop offset="0%" stopColor="#34d399" stopOpacity="0.45" />
                <stop offset="100%" stopColor="#34d399" stopOpacity="0" />
              </radialGradient>
            </defs>
            <rect width="600" height="260" fill="url(#nyGlowGold)" />
            <rect width="600" height="260" fill="url(#nyGlowEmerald)" />
            <g stroke="#fde68a" strokeOpacity="0.35" strokeWidth="1">
              <circle cx="515" cy="48" r="34" fill="none" />
              <circle cx="515" cy="48" r="62" fill="none" strokeDasharray="3 6" />
              <line x1="485" y1="18" x2="545" y2="78" />
              <line x1="545" y1="18" x2="485" y2="78" />
              <circle cx="72" cy="44" r="2.5" fill="#fde68a" />
              <circle cx="152" cy="24" r="1.5" fill="#fde68a" />
              <circle cx="386" cy="36" r="2" fill="#fde68a" />
              <circle cx="448" cy="112" r="1.5" fill="#fde68a" />
              <circle cx="242" cy="54" r="1.5" fill="#a7f3d0" />
            </g>
          </svg>

          <button
            type="button"
            onClick={handleClose}
            aria-label="Close greeting"
            className="absolute right-4 top-4 rounded-lg p-1.5 text-white/70 transition hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="size-5" />
          </button>

          <div className="relative space-y-5">
            <div className="flex items-center gap-3">
              {targetBiz.logoUrl ? (
                <img
                  src={targetBiz.logoUrl}
                  alt={targetBiz.name}
                  className="size-11 rounded-xl border border-white/20 bg-white/95 object-contain p-1"
                />
              ) : (
                <div className="flex size-11 items-center justify-center rounded-xl border border-amber-300/40 bg-amber-400/15 text-amber-200">
                  <Sparkles className="size-5" />
                </div>
              )}
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-300">
                  {previewMode ? 'Preview · ' : ''}
                  {period.isCalendarNewYear ? 'Happy New Year' : 'New Accounting Period'}
                </div>
                <div className="text-sm font-semibold text-white/90">{targetBiz.name}</div>
              </div>
            </div>

            {/* Year Transition Headline */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-3 font-bold tracking-tight tabular-nums">
                <span className="text-3xl text-white/60 sm:text-4xl">{period.prevYearLabel}</span>
                <ArrowRight className="size-6 text-amber-300 sm:size-7" />
                <span className="bg-gradient-to-r from-amber-200 via-yellow-300 to-emerald-200 bg-clip-text text-4xl text-transparent sm:text-5xl">
                  {period.newYearLabel}
                </span>
              </div>
              <h2
                id="new-year-greeting-title"
                className="text-xl font-bold leading-snug text-white sm:text-2xl"
              >
                {period.prevYearLabel} has come to a successful close. Welcome to{' '}
                {period.newYearLabel}!
              </h2>
              <p className="max-w-xl text-sm leading-relaxed text-emerald-50/85">
                Hello {firstName}, a brand new accounting year has begun on{' '}
                <strong className="text-amber-200">{period.periodDisplayLabel}</strong>. Thank you
                for your dedication, integrity, and hard work throughout the year just ended.
              </p>
            </div>
          </div>
        </div>

        {/* Body Content */}
        <div className="space-y-5 px-6 py-6 sm:px-9 sm:py-7">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-border bg-muted/30 p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                <Users className="size-4" />
                <span>To All Staff</span>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                We congratulate every team member for a successful {period.prevYearLabel} and wish
                you good health, peace, growth, and remarkable achievements in {period.newYearLabel}.
              </p>
            </div>
            <div className="rounded-xl border border-border bg-muted/30 p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400">
                <HeartHandshake className="size-4" />
                <span>To Our Customers</span>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                We sincerely thank all our valued customers for their loyal patronage in{' '}
                {period.prevYearLabel} and wish them a brighter, more prosperous {period.newYearLabel} ahead.
              </p>
            </div>
          </div>

          {isCeo && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background px-4 py-3 text-xs">
              <div className="flex items-center gap-2 text-muted-foreground">
                {alreadyDispatched ? (
                  <>
                    <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
                    <span>
                      Greeting SMS sent:{' '}
                      <strong className="text-foreground">
                        {targetBiz.smsSettings?.lastNewYearSmsSummary || period.periodKey}
                      </strong>
                    </span>
                  </>
                ) : (
                  <>
                    <CalendarDays className="size-4 shrink-0 text-amber-600" />
                    <span>
                      {smsSettings?.newYearSmsEnabled === false
                        ? 'Automatic New Year greeting SMS is currently paused.'
                        : targetBiz.smsSettings?.enabled && targetBiz.smsSettings?.hasApiKey
                          ? `Automatic staff & customer greeting SMS scheduled for ${period.periodDisplayLabel}.`
                          : 'Activate SMS Center to automatically send staff & customer greeting SMS.'}
                    </span>
                  </>
                )}
              </div>
              {!previewMode && (
                <button
                  type="button"
                  onClick={handleOpenSmsSettings}
                  className="font-semibold text-primary hover:underline cursor-pointer"
                >
                  Manage SMS Greetings
                </button>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleClose}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-emerald-700 px-5 text-sm font-semibold text-white transition hover:bg-emerald-800 cursor-pointer"
            >
              <span>
                {previewMode ? 'Close Preview' : `Begin ${period.newYearLabel} Workspace`}
              </span>
              <ArrowRight className="size-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
