import React, { useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, FileText, Printer, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatDate, formatMoney } from '../lib/format';
import {
  PRINT_JOB_STATUS_LABELS,
  collectPendingPrintJobReminders,
} from '../lib/invoiceJobGate';

/**
 * Pops up every time any user logs in (or starts a fresh session) when there are
 * unfinished/undelivered print jobs — prioritizing invoices held back from Debtors
 * and Debt Recovery SMS until their linked job is completely done and delivered.
 */
export function PendingPrintJobsReminderModal() {
  const { workspace, user, loginSessionTick, setActiveBusinessId, navigate } = useApp();
  const [dismissedTick, setDismissedTick] = useState<number | null>(null);

  const allowedBizIds = useMemo(
    () => new Set((workspace?.businesses || []).map((b) => b.id)),
    [workspace?.businesses]
  );

  const bizMap = useMemo(
    () => new Map((workspace?.businesses || []).map((b) => [b.id, b])),
    [workspace?.businesses]
  );

  const reminders = useMemo(
    () =>
      collectPendingPrintJobReminders({
        allowedBizIds,
        invoices: workspace?.invoices || [],
        printJobs: workspace?.printJobs || [],
      }),
    [allowedBizIds, workspace?.invoices, workspace?.printJobs]
  );

  const heldInvoiceCount = useMemo(
    () => reminders.filter((r) => r.isHeldFromDebtors).length,
    [reminders]
  );
  const overdueCount = useMemo(
    () => reminders.filter((r) => r.isOverdue).length,
    [reminders]
  );

  // Dismissed only in memory for this login tick — always reappears on the next login!
  if (!user || !workspace || reminders.length === 0 || dismissedTick === loginSessionTick) {
    return null;
  }

  const dismiss = () => setDismissedTick(loginSessionTick);

  const openPrintJobs = (businessId?: string) => {
    if (businessId) setActiveBusinessId(businessId);
    dismiss();
    navigate('/industry/print-jobs');
  };

  const openInvoice = (businessId: string, invoiceId: string) => {
    setActiveBusinessId(businessId);
    dismiss();
    navigate(`/sales/invoices/${invoiceId}`);
  };

  const firstBusinessId = reminders[0]?.job.businessId;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Pending print jobs reminder"
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/65 p-4"
    >
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-amber-500/40 bg-card text-card-foreground shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-border bg-amber-500/10 px-5 py-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 text-amber-700 dark:text-amber-300">
              <AlertTriangle className="size-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-foreground">
                Pending Print Jobs Reminder
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {reminders.length} print job{reminders.length === 1 ? '' : 's'} not yet completed and delivered
                {heldInvoiceCount > 0
                  ? ` · ${heldInvoiceCount} linked invoice${heldInvoiceCount === 1 ? ' is' : 's are'} held from Debtors & debt recovery SMS`
                  : ''}
                {overdueCount > 0 ? ` · ${overdueCount} overdue` : ''}.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={dismiss}
            aria-label="Dismiss reminder for this login"
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Job list */}
        <div className="overflow-y-auto p-4 sm:p-5 space-y-2.5">
          {reminders.slice(0, 20).map(({ job, invoice, invoiceBalance, isHeldFromDebtors, isOverdue }) => {
            const biz = bizMap.get(job.businessId);
            const currency = biz?.currency || 'GHS';
            const statusLabel = PRINT_JOB_STATUS_LABELS[job.status] || job.status;
            return (
              <div
                key={job.id}
                className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5 text-xs ${
                  isOverdue
                    ? 'border-destructive/40 bg-destructive/5'
                    : isHeldFromDebtors
                    ? 'border-amber-500/40 bg-amber-500/5'
                    : 'border-border bg-background'
                }`}
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono font-semibold text-foreground">{job.jobNumber}</span>
                    <span className="rounded bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
                      {statusLabel}
                    </span>
                    {isOverdue && (
                      <span className="rounded bg-destructive/15 px-2 py-0.5 text-[10px] font-semibold text-destructive">
                        Overdue
                      </span>
                    )}
                    {isHeldFromDebtors && (
                      <span className="rounded bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-200">
                        Held from Debtors
                      </span>
                    )}
                  </div>
                  <div className="font-medium text-sm text-foreground truncate">{job.title}</div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
                    <span>{job.customerName}</span>
                    <span>·</span>
                    <span>Due {job.dueDate ? formatDate(job.dueDate) : '—'}</span>
                    {job.assignedEmployeeName && (
                      <>
                        <span>·</span>
                        <span>Handler: {job.assignedEmployeeName}</span>
                      </>
                    )}
                    {biz && (
                      <>
                        <span>·</span>
                        <span>{biz.tradingName || biz.name}</span>
                      </>
                    )}
                  </div>
                  {invoice && (
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => openInvoice(job.businessId, invoice.id)}
                        className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                      >
                        <FileText className="size-3" />
                        {invoice.invoiceNumber}
                      </button>
                      {invoiceBalance > 0.01 && (
                        <span className="text-[11px] text-amber-800 dark:text-amber-300 tabular-nums">
                          Balance {formatMoney(invoiceBalance, currency)} — no debt SMS until delivered
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => openPrintJobs(job.businessId)}
                  className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-border bg-card px-2.5 text-[11px] font-semibold text-foreground hover:bg-secondary cursor-pointer"
                >
                  <Printer className="size-3.5 text-primary" />
                  Open Job
                </button>
              </div>
            );
          })}
          {reminders.length > 20 && (
            <p className="text-center text-xs text-muted-foreground pt-1">
              +{reminders.length - 20} more pending print job(s) in the Print Jobs queue.
            </p>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/30 px-5 py-3.5">
          <p className="text-[11px] text-muted-foreground">
            This reminder appears for all users on every login until linked jobs are marked <strong>Delivered</strong>.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={dismiss}
              className="h-9 rounded-md border border-border bg-card px-3.5 text-xs font-medium text-foreground hover:bg-secondary cursor-pointer"
            >
              Remind me next login
            </button>
            <button
              type="button"
              onClick={() => openPrintJobs(firstBusinessId)}
              className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground hover:opacity-90 cursor-pointer"
            >
              Open Print Jobs
              <ArrowRight className="size-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
