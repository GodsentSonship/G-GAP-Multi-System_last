import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  HelpCircle,
  Loader2,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatMoney } from '../lib/format';
import { entryFlowBadge, entryTypeLabel } from './DailyClosingDaybook';
import type { DailyClosingEntry, MoneyAccount } from '../types/ggap';

export interface AiClosingAnalysis {
  summary: string;
  actualCash: number | null;
  actualMomo: number | null;
  actualBank: number | null;
  bankActuals: Array<{ moneyAccountId: string; amount: number }>;
  entries: DailyClosingEntry[];
  notes: string;
  warnings: string[];
  tips: string[];
  questions: string[];
}

interface DailyClosingAiAssistantProps {
  businessId: string;
  closingDate: string;
  currency: string;
  isCeo: boolean;
  bankAccounts: MoneyAccount[];
  momoAccounts: MoneyAccount[];
  onApply: (payload: {
    entries: DailyClosingEntry[];
    actualCash: number | null;
    actualMomo: number | null;
    actualBank: number | null;
    bankActuals: Array<{ moneyAccountId: string; amount: number }>;
    notes: string;
  }) => void;
  onError: (msg: string) => void;
}

const EXAMPLE_PROMPTS = [
  'Counted 850 cash in drawer. MoMo received today is 420. Paid 60 cash for fuel and 40 cash for lunch. Deposited 300 cash to bank.',
  'Drawer has 520 cash. Took 100 from MoMo to cash. Paid 50 susu from cash and 20 personal transport.',
  'Cash left 400. Deposited 250 from MoMo to bank. Bought paper for 85 paid by MoMo.',
];

export function DailyClosingAiAssistant({
  businessId,
  closingDate,
  currency,
  isCeo,
  bankAccounts,
  momoAccounts,
  onApply,
  onError,
}: DailyClosingAiAssistantProps) {
  const [details, setDetails] = useState('');
  const [cashHint, setCashHint] = useState('');
  const [momoHint, setMomoHint] = useState('');
  const [bankHint, setBankHint] = useState('');
  const [showGuide, setShowGuide] = useState(false);

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [analysis, setAnalysis] = useState<AiClosingAnalysis | null>(null);
  const [excludedIds, setExcludedIds] = useState<Set<string>>(new Set());

  const accountNameById = new Map<string, string>();
  for (const a of [...bankAccounts, ...momoAccounts]) accountNameById.set(a.id, a.name);

  async function handleAnalyze() {
    setErrorMsg('');
    if (!details.trim() && !cashHint.trim() && !momoHint.trim() && !bankHint.trim()) {
      setErrorMsg('Describe what happened today or enter at least one amount first.');
      return;
    }

    setBusy(true);
    try {
      const res = await api.analyzeDailyClosingWithAi({
        businessId,
        closingDate,
        details: details.trim(),
        cashCounted: cashHint.trim() || undefined,
        momoAmount: momoHint.trim() || undefined,
        bankAmount: bankHint.trim() || undefined,
      });
      setAnalysis(res.analysis);
      setExcludedIds(new Set());
    } catch (err) {
      const msg = (err as Error).message || 'Could not analyze closing details right now.';
      setErrorMsg(msg);
      onError(msg);
    } finally {
      setBusy(false);
    }
  }

  function toggleEntry(id: string) {
    setExcludedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function handleApplyPreview() {
    if (!analysis) return;
    const selectedEntries = analysis.entries.filter((e) => !excludedIds.has(e.id));
    onApply({
      entries: selectedEntries,
      actualCash: analysis.actualCash,
      actualMomo: analysis.actualMomo,
      actualBank: analysis.actualBank,
      bankActuals: analysis.bankActuals,
      notes: analysis.notes,
    });
    setAnalysis(null);
  }

  function handleReset() {
    setAnalysis(null);
    setExcludedIds(new Set());
    setErrorMsg('');
  }

  return (
    <section className="rounded-xl border border-primary/30 bg-primary/[0.03] p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground mt-0.5">
            <Sparkles className="size-4" />
          </span>
          <div>
            <h2 className="text-base font-bold text-foreground">
              AI Closing Assistant
            </h2>
            <p className="text-xs text-muted-foreground">
              Tell us today&apos;s closing details in plain words. AI checks for mistakes, previews everything, and fills the form for you to review before submitting.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setShowGuide((v) => !v)}
          className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted/50 cursor-pointer"
        >
          <HelpCircle className="size-3.5" />
          {showGuide ? 'Hide tips' : 'How to avoid mistakes'}
        </button>
      </div>

      {showGuide && (
        <div className="rounded-lg border border-border bg-background p-3.5 text-xs space-y-1.5 text-muted-foreground">
          <strong className="text-foreground block">3 quick tips before analyzing:</strong>
          <p>
            1. <strong>Only mention items not yet entered in the system</strong> — invoice payments and expenses already saved today are counted automatically.
          </p>
          <p>
            2. <strong>Say clearly how money moved</strong> — e.g. &ldquo;paid 50 fuel from cash&rdquo;, &ldquo;deposited 300 cash to bank&rdquo;, or &ldquo;withdrew 200 from bank to drawer&rdquo;.
          </p>
          <p>
            3. <strong>{isCeo ? 'Check your closing balances' : 'Include system invoice payments in MoMo & Bank'}</strong> —{' '}
            {isCeo
              ? 'enter the final cash in drawer and closing MoMo/Bank balances.'
              : 'enter the total MoMo and Bank transfers received today (including system invoices), then count physical cash left.'}
          </p>
        </div>
      )}

      {!analysis ? (
        <div className="space-y-3">
          {/* Optional quick numeric fields */}
          <div className="grid gap-3 sm:grid-cols-3 text-xs">
            <label className="space-y-1">
              <span className="font-medium text-foreground">
                Cash counted ({currency}) <span className="text-muted-foreground">(optional)</span>
              </span>
              <input
                type="number"
                step="0.01"
                min="0"
                placeholder="e.g. 850.00"
                value={cashHint}
                onChange={(e) => setCashHint(e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-right font-semibold tabular-nums"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-foreground">
                {isCeo ? `Closing MoMo (${currency})` : `MoMo received today (${currency})`}{' '}
                <span className="text-muted-foreground">(opt.)</span>
              </span>
              <input
                type="number"
                step="0.01"
                min="0"
                placeholder="e.g. 420.00"
                value={momoHint}
                onChange={(e) => setMomoHint(e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-right font-semibold tabular-nums"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-foreground">
                {isCeo ? `Closing Bank (${currency})` : `Bank received today (${currency})`}{' '}
                <span className="text-muted-foreground">(opt.)</span>
              </span>
              <input
                type="number"
                step="0.01"
                min="0"
                placeholder="e.g. 1200.00"
                value={bankHint}
                onChange={(e) => setBankHint(e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-right font-semibold tabular-nums"
              />
            </label>
          </div>

          {/* Plain-language input */}
          <label className="block space-y-1 text-xs">
            <span className="font-semibold text-foreground">
              What happened today? (expenses, bank deposits, withdrawals, susu, slip refs)
            </span>
            <textarea
              rows={3}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Example: Counted 850 cash in drawer. Paid 60 cash for fuel and 40 cash for lunch. Deposited 300 cash to GCB Bank (slip #442). Paid 50 susu from cash."
              className="w-full rounded-lg border border-input bg-background p-3 text-sm leading-relaxed"
            />
          </label>

          {/* Clickable examples */}
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="text-muted-foreground mr-1">Try example:</span>
            {EXAMPLE_PROMPTS.map((ex, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setDetails(ex)}
                className="rounded-md border border-border bg-background px-2 py-1 text-muted-foreground hover:text-foreground hover:bg-muted/50 cursor-pointer"
              >
                Example {i + 1}
              </button>
            ))}
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-900 dark:text-rose-200">
              <AlertTriangle className="size-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-[11px] text-muted-foreground">
              Nothing is submitted yet — you will preview and review first.
            </span>
            <button
              type="button"
              onClick={handleAnalyze}
              disabled={busy}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-primary px-5 text-xs font-semibold text-primary-foreground shadow-xs hover:opacity-95 disabled:opacity-60 cursor-pointer"
            >
              {busy ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Analyzing...
                </>
              ) : (
                <>
                  <Sparkles className="size-4" />
                  Analyze &amp; Preview Closing
                </>
              )}
            </button>
          </div>
        </div>
      ) : (
        /* Interactive AI Preview Card */
        <div className="space-y-4 rounded-xl border border-border bg-background p-4 text-xs">
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border pb-3">
            <div className="space-y-0.5">
              <div className="flex items-center gap-1.5 text-sm font-bold text-foreground">
                <CheckCircle2 className="size-4 text-emerald-600" />
                Preview of AI Analysis
              </div>
              <p className="text-xs text-muted-foreground">{analysis.summary}</p>
            </div>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-[11px] font-medium hover:bg-muted/50 cursor-pointer"
            >
              <RotateCcw className="size-3" />
              Edit Details
            </button>
          </div>

          {/* Warnings / Mistake Checks */}
          {analysis.warnings.length > 0 && (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 space-y-1">
              <div className="font-semibold text-amber-950 dark:text-amber-200 flex items-center gap-1.5">
                <AlertTriangle className="size-3.5" />
                Check these before applying
              </div>
              <ul className="list-disc pl-5 space-y-0.5 text-amber-950/90 dark:text-amber-100/90">
                {analysis.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Extracted Counted Balances */}
          {(analysis.actualCash !== null ||
            analysis.actualMomo !== null ||
            analysis.actualBank !== null ||
            analysis.bankActuals.length > 0) && (
            <div className="space-y-1.5">
              <div className="font-semibold text-foreground">Balances to fill in Step 2</div>
              <div className="grid gap-2 sm:grid-cols-3 tabular-nums">
                {analysis.actualCash !== null && (
                  <div className="rounded-lg border border-border bg-muted/20 px-3 py-2">
                    <div className="text-[11px] text-muted-foreground">Cash counted</div>
                    <div className="text-sm font-bold text-foreground">
                      {formatMoney(analysis.actualCash, currency)}
                    </div>
                  </div>
                )}
                {analysis.actualMomo !== null && (
                  <div className="rounded-lg border border-border bg-muted/20 px-3 py-2">
                    <div className="text-[11px] text-muted-foreground">
                      {isCeo ? 'Closing MoMo balance' : 'MoMo received today'}
                    </div>
                    <div className="text-sm font-bold text-foreground">
                      {formatMoney(analysis.actualMomo, currency)}
                    </div>
                  </div>
                )}
                {analysis.bankActuals.length > 0 ? (
                  analysis.bankActuals.map((ba) => (
                    <div key={ba.moneyAccountId} className="rounded-lg border border-border bg-muted/20 px-3 py-2">
                      <div className="text-[11px] text-muted-foreground">
                        {accountNameById.get(ba.moneyAccountId) || 'Bank Account'}
                      </div>
                      <div className="text-sm font-bold text-foreground">
                        {formatMoney(ba.amount, currency)}
                      </div>
                    </div>
                  ))
                ) : analysis.actualBank !== null ? (
                  <div className="rounded-lg border border-border bg-muted/20 px-3 py-2">
                    <div className="text-[11px] text-muted-foreground">
                      {isCeo ? 'Closing Bank balance' : 'Bank transfers received'}
                    </div>
                    <div className="text-sm font-bold text-foreground">
                      {formatMoney(analysis.actualBank, currency)}
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          )}

          {/* Extracted Daybook Entries Preview */}
          <div className="space-y-1.5">
            <div className="font-semibold text-foreground">
              Entries to add in Step 1 ({analysis.entries.length - excludedIds.size} of{' '}
              {analysis.entries.length} selected)
            </div>
            {analysis.entries.length === 0 ? (
              <p className="text-muted-foreground">
                No extra expenses, deposits, transfers, or susu detected.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-border">
                <table className="w-full text-xs">
                  <thead className="bg-muted/40 text-muted-foreground border-b border-border/60">
                    <tr>
                      <th className="px-2.5 py-2 w-9 text-center">Use</th>
                      <th className="px-3 py-2 text-left font-medium">Type</th>
                      <th className="px-3 py-2 text-left font-medium">Description</th>
                      <th className="px-3 py-2 text-left font-medium">Flow</th>
                      <th className="px-3 py-2 text-right font-medium">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60 tabular-nums">
                    {analysis.entries.map((entry) => {
                      const checked = !excludedIds.has(entry.id);
                      const badge = entryFlowBadge(entry);
                      const accMeta = [
                        entry.category,
                        entry.moneyAccountId ? accountNameById.get(entry.moneyAccountId) : undefined,
                        entry.targetAccountId && entry.targetAccountId !== entry.moneyAccountId
                          ? `→ ${accountNameById.get(entry.targetAccountId) || ''}`
                          : undefined,
                        entry.reference ? `Ref: ${entry.reference}` : undefined,
                      ]
                        .filter(Boolean)
                        .join(' · ');
                      return (
                        <tr key={entry.id} className={checked ? '' : 'opacity-45'}>
                          <td className="px-2.5 py-2 text-center">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleEntry(entry.id)}
                              className="size-3.5 accent-primary cursor-pointer"
                            />
                          </td>
                          <td className="px-3 py-2 font-medium whitespace-nowrap">
                            {entryTypeLabel(entry)}
                          </td>
                          <td className="px-3 py-2">
                            <div>{entry.description}</div>
                            {accMeta && (
                              <div className="text-[10px] text-muted-foreground">{accMeta}</div>
                            )}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            <span
                              className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold ${badge.tone}`}
                            >
                              {badge.text}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right font-semibold whitespace-nowrap">
                            {formatMoney(entry.amount, currency)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {analysis.notes && (
            <div className="rounded-lg border border-border bg-muted/20 px-3 py-2">
              <span className="font-semibold text-foreground">Suggested notes: </span>
              <span className="text-muted-foreground">{analysis.notes}</span>
            </div>
          )}

          {(analysis.tips.length > 0 || analysis.questions.length > 0) && (
            <div className="grid gap-2.5 sm:grid-cols-2">
              {analysis.tips.length > 0 && (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 space-y-1">
                  <div className="font-semibold text-emerald-800 dark:text-emerald-300">
                    Double-check tips
                  </div>
                  <ul className="list-disc pl-4 space-y-0.5 text-muted-foreground">
                    {analysis.tips.map((t, i) => (
                      <li key={i}>{t}</li>
                    ))}
                  </ul>
                </div>
              )}
              {analysis.questions.length > 0 && (
                <div className="rounded-lg border border-sky-500/30 bg-sky-500/5 p-3 space-y-1">
                  <div className="font-semibold text-sky-800 dark:text-sky-300">
                    Please confirm
                  </div>
                  <ul className="list-disc pl-4 space-y-0.5 text-muted-foreground">
                    {analysis.questions.map((q, i) => (
                      <li key={i}>{q}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
            <span className="text-[11px] text-muted-foreground">
              Review the Cash Book summary after applying, then{' '}
              {isCeo ? 'approve & close the day.' : 'submit for CEO confirmation.'}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleReset}
                className="h-9 rounded-md border border-border bg-background px-3 text-xs font-medium hover:bg-muted/50 cursor-pointer"
              >
                Discard
              </button>
              <button
                type="button"
                onClick={handleApplyPreview}
                className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground hover:opacity-95 cursor-pointer"
              >
                Fill Closing Form &amp; Review
                <ArrowRight className="size-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
