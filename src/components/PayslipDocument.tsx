import React from 'react';
import { computeEmployeeAttendanceForPeriod } from '../lib/attendance';
import type { AttendanceRecord, Business, Employee, GlobalSettings, PayrollRun } from '../types/ggap';

export interface PayslipDocumentProps {
  run: PayrollRun;
  item: PayrollRun['items'][number];
  allRuns?: PayrollRun[];
  attendanceRecords?: AttendanceRecord[];
  business?: Business | null;
  settings?: GlobalSettings | null;
  employee?: Employee | null;
}

interface EarningLine {
  label: string;
  hours?: number;
  rate?: number;
  amount: number;
}

interface DeductionLine {
  label: string;
  amount: number;
}

function currencySymbol(currency = 'GHS'): string {
  const code = (currency || 'GHS').trim().toUpperCase();
  if (code === 'GHS') return 'GH₵';
  if (code === 'USD') return '$';
  if (code === 'GBP') return '£';
  if (code === 'EUR') return '€';
  return code;
}

function formatNumberOrDash(value: number): string {
  if (!Number.isFinite(value) || Math.abs(value) < 0.005) return '-';
  return value.toLocaleString('en-GH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatTotalCurrency(value: number, currency = 'GHS'): string {
  const safe = Number.isFinite(value) ? value : 0;
  const formatted = safe.toLocaleString('en-GH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${currencySymbol(currency)} ${formatted}`;
}

function normalizeLabelKey(label: string): string {
  return label
    .trim()
    .toLowerCase()
    .replace(/\s*·\s*exempt/gi, '')
    .replace(/\s*\(probation\s*exempt\)/gi, '')
    .replace(/\s+/g, ' ');
}

function formatPayType(employmentType?: Employee['employmentType']): string {
  if (!employmentType || employmentType === 'full_time') return 'Monthly';
  if (employmentType === 'part_time') return 'Part-Time';
  if (employmentType === 'apprentice') return 'Apprentice';
  return 'Monthly';
}

function buildEarningsLines(
  item: PayrollRun['items'][number],
  employee?: Employee | null
): EarningLine[] {
  if (item.earningsBreakdown && item.earningsBreakdown.length > 0) {
    return item.earningsBreakdown.map((e) => ({
      label: e.label,
      hours: e.hours,
      rate: e.rate,
      amount: Number(e.amount || 0),
    }));
  }

  const gross = Number(item.gross || 0);
  const rawBasic =
    item.basicSalary !== undefined
      ? Number(item.basicSalary)
      : employee?.basicSalary !== undefined
        ? Math.min(gross, Number(employee.basicSalary))
        : gross;
  const allowAmt =
    item.allowances !== undefined
      ? Number(item.allowances)
      : Math.max(0, Math.round((gross - rawBasic) * 100) / 100);
  const basicAmt =
    item.basicSalary !== undefined
      ? Number(item.basicSalary)
      : Math.max(0, Math.round((gross - allowAmt) * 100) / 100);

  const lines: EarningLine[] = [{ label: 'Basic Salary', amount: basicAmt }];
  if (allowAmt > 0) {
    lines.push({ label: 'Fixed Allowances', amount: allowAmt });
  }
  return lines;
}

function buildDeductionLines(item: PayrollRun['items'][number]): DeductionLine[] {
  if (item.deductionsBreakdown && item.deductionsBreakdown.length > 0) {
    return item.deductionsBreakdown.map((d) => ({
      label: d.label,
      amount: Number(d.amount || 0),
    }));
  }

  const onProbation = Boolean(item.onProbation);
  const paye = Number(item.paye || 0);
  const ssnitEmp = onProbation ? 0 : Number(item.ssnitEmployee || 0);
  const savings = Number(item.employeeSavings || 0);
  const loanDed = Number(item.loanDeduction || 0);
  const totalOther = Number(item.otherDeductions || 0);
  const remainingOther = Math.max(0, Math.round((totalOther - loanDed) * 100) / 100);

  const lines: DeductionLine[] = [
    { label: 'GRA PAYE Tax', amount: paye },
    {
      label: onProbation ? 'SSNIT (Employee 5.5% · Exempt)' : 'SSNIT (Employee 5.5%)',
      amount: ssnitEmp,
    },
    { label: 'Employee Savings', amount: savings },
  ];

  if (loanDed > 0) {
    lines.push({ label: 'Staff Loan Repayment', amount: loanDed });
  }
  if (remainingOther > 0) {
    lines.push({ label: 'Other Deductions', amount: remainingOther });
  }

  return lines;
}

function computeTotalDeductions(item: PayrollRun['items'][number]): number {
  if (item.deductionsBreakdown && item.deductionsBreakdown.length > 0) {
    return (
      Math.round(
        item.deductionsBreakdown.reduce((sum, d) => sum + Number(d.amount || 0), 0) * 100
      ) / 100
    );
  }
  const ssnitEmp = item.onProbation ? 0 : Number(item.ssnitEmployee || 0);
  return (
    Math.round(
      (Number(item.paye || 0) +
        ssnitEmp +
        Number(item.employeeSavings || 0) +
        Number(item.otherDeductions || 0)) *
        100
    ) / 100
  );
}

export function PayslipDocument({
  run,
  item,
  allRuns = [],
  attendanceRecords = [],
  business,
  settings,
  employee,
}: PayslipDocumentProps) {
  const currency = business?.currency || 'GHS';
  const companyName = business?.name || settings?.groupName || "G'GAP ENTERPRISE";
  const logoUrl = business?.logoUrl || settings?.logoUrl || '';
  const voucherNo = run.voucherNo || `PV-${(run.runDate || '').slice(0, 4)}-${run.id.slice(-4).toUpperCase()}`;

  const businessAddress = [
    business?.address || settings?.address,
    business?.district,
    business?.region ? `${business.region} Region` : '',
  ]
    .filter(Boolean)
    .join(', ');

  const businessPhone = business?.phone || settings?.phone || '';
  const businessEmail = business?.email || settings?.email || '';
  const businessContactLine = [
    businessPhone ? `Phone: ${businessPhone}` : '',
    businessEmail ? `Email: ${businessEmail}` : '',
  ]
    .filter(Boolean)
    .join(', ');

  const onProbation = Boolean(item.onProbation ?? employee?.onProbation);
  const ssnitNumber = onProbation
    ? 'EXEMPT'
    : employee?.ssnitNumber || item.ssnitNumber || '—';
  const taxCode = employee?.tinNumber || 'GRA PAYE';
  const payDate = run.paidDate || run.runDate || '—';
  const payType = formatPayType(employee?.employmentType);

  const payoutMethod = item.payoutMethod || employee?.payoutMethod || 'momo';
  const payoutDetails =
    item.payoutAccount ||
    (payoutMethod === 'bank'
      ? [employee?.bankName, employee?.bankAccount].filter(Boolean).join(' · ') || 'Bank Transfer'
      : [employee?.momoNetwork || 'MTN', employee?.momoNumber || employee?.phone]
          .filter(Boolean)
          .join(' · ') || 'Mobile Money');
  const payoutLabel = payoutMethod === 'bank' ? `Bank Transfer (${payoutDetails})` : `Mobile Money (${payoutDetails})`;

  const empAddressLine1 =
    employee?.residentialAddress ||
    item.jobTitle ||
    employee?.jobTitle ||
    'Staff Employee';
  const empAddressLine2 = [
    employee?.residentialAddress ? item.jobTitle || employee?.jobTitle : '',
    employee?.district,
    employee?.region ? `${employee.region} Region` : '',
  ]
    .filter(Boolean)
    .join(', ');

  // Compute YTD across eligible approved/paid runs in the same calendar year up to this run
  const targetYear = (run.runDate || '').slice(0, 4);
  const indexMap = new Map<string, number>();
  allRuns.forEach((r, idx) => indexMap.set(r.id, idx));

  const yearRunsAsc = allRuns
    .filter(
      (r) =>
        r.businessId === run.businessId &&
        (r.status === 'approved' || r.status === 'paid') &&
        (!targetYear || (r.runDate || '').slice(0, 4) === targetYear)
    )
    .sort((a, b) => {
      const cmp = (a.runDate || '').localeCompare(b.runDate || '');
      if (cmp !== 0) return cmp;
      // Earlier unshifted items have larger index in workspace.payrollRuns
      return (indexMap.get(b.id) ?? 0) - (indexMap.get(a.id) ?? 0);
    });

  const targetIdx = yearRunsAsc.findIndex((r) => r.id === run.id);
  const ytdRuns =
    targetIdx >= 0
      ? yearRunsAsc.slice(0, targetIdx + 1)
      : [run];

  const earningYtdMap = new Map<string, number>();
  const deductionYtdMap = new Map<string, number>();
  let grossYtd = 0;
  let totalDeductionsYtd = 0;
  let netPayYtd = 0;

  for (const r of ytdRuns) {
    const matched = r.items.find(
      (i) =>
        i.employeeId === item.employeeId ||
        (item.staffNumber && i.staffNumber && i.staffNumber === item.staffNumber)
    );
    if (!matched) continue;

    grossYtd += Number(matched.gross || 0);
    totalDeductionsYtd += computeTotalDeductions(matched);
    netPayYtd += Number(matched.netPay || 0);

    for (const eLine of buildEarningsLines(matched, employee)) {
      const key = normalizeLabelKey(eLine.label);
      earningYtdMap.set(key, (earningYtdMap.get(key) || 0) + Number(eLine.amount || 0));
    }
    for (const dLine of buildDeductionLines(matched)) {
      const key = normalizeLabelKey(dLine.label);
      deductionYtdMap.set(key, (deductionYtdMap.get(key) || 0) + Number(dLine.amount || 0));
    }
  }

  const currentEarnings = buildEarningsLines(item, employee);
  const currentDeductions = buildDeductionLines(item);
  const currentGross = Number(item.gross || 0);
  const currentTotalDeductions = computeTotalDeductions(item);
  const currentNetPay = Number(item.netPay || 0);

  const attSummary = computeEmployeeAttendanceForPeriod(
    attendanceRecords,
    run.businessId,
    item.employeeId,
    run.monthLabel,
    run.runDate
  );
  const daysWorked = attSummary.hasRecords ? attSummary.daysWorked : Number(item.daysWorked ?? 0);
  const daysLate = attSummary.hasRecords ? attSummary.daysLate : Number(item.daysLate ?? 0);

  const earningsRowsCount = Math.max(7, currentEarnings.length);
  const deductionRowsCount = Math.max(6, currentDeductions.length);

  const contactFooter = [
    business?.name ? `${business.name} HR / Accounts` : companyName,
    businessPhone,
    businessEmail,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="overflow-x-auto pb-2 print:overflow-visible print:pb-0">
      <div className="payslip-sheet mx-auto w-full min-w-[660px] max-w-[210mm] border border-[#CBD5E1] bg-white px-8 py-7 text-[#111827] shadow-[0_6px_26px_rgba(15,23,42,0.08)] print:min-w-0 print:border-0 print:px-4 print:py-3 print:shadow-none">
        {/* Top Company + PAYSLIP Header */}
        <div className="flex items-start justify-between gap-6">
          <div className="flex items-start gap-3.5">
            {logoUrl && (
              <img
                src={logoUrl}
                alt={`${companyName} logo`}
                referrerPolicy="no-referrer"
                className="mt-0.5 h-12 w-12 shrink-0 object-contain"
              />
            )}
            <div>
              <h2 className="text-[22px] font-bold tracking-tight text-[#3373A8] leading-tight">
                {companyName}
              </h2>
              {businessAddress && (
                <p className="mt-1 text-[11px] text-[#3373A8] leading-snug">{businessAddress}</p>
              )}
              {businessContactLine && (
                <p className="text-[11px] text-[#3373A8] leading-snug">{businessContactLine}</p>
              )}
            </div>
          </div>

          <div className="text-right">
            <div className="text-[26px] font-bold uppercase tracking-[0.04em] text-[#3373A8] leading-none">
              PAYSLIP
            </div>
          </div>
        </div>

        {/* Two-Column Metadata Section */}
        <div className="mt-6 grid grid-cols-[44%_51%] items-start justify-between gap-4">
          {/* Left: Employee Information */}
          <div>
            <div className="bg-[#6393C4] px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-[0.04em] text-white">
              EMPLOYEE INFORMATION
            </div>
            <div className="mt-2 space-y-1 text-[11.5px] text-[#111827] leading-snug">
              <div className="text-[13.5px] font-bold text-[#111827]">{item.fullName}</div>
              {empAddressLine1 && <p>{empAddressLine1}</p>}
              {empAddressLine2 && <p>{empAddressLine2}</p>}
              <p className="pt-1">Phone: {employee?.phone || '—'}</p>
              <p>Email: {employee?.email || '—'}</p>
            </div>
          </div>

          {/* Right: 3x2 Metadata Grid + Payment Method */}
          <div>
            <table className="w-full border-collapse text-center text-[10.5px] tabular-nums">
              <colgroup>
                <col className="w-1/3" />
                <col className="w-1/3" />
                <col className="w-1/3" />
              </colgroup>
              <tbody>
                <tr className="bg-[#6393C4] text-white">
                  <th className="border-r border-white px-2 py-1 font-semibold uppercase tracking-wide">
                    PAY DATE
                  </th>
                  <th className="border-r border-white px-2 py-1 font-semibold uppercase tracking-wide">
                    PAY TYPE
                  </th>
                  <th className="px-2 py-1 font-semibold uppercase tracking-wide">PERIOD</th>
                </tr>
                <tr className="bg-[#E9EDF2] text-[11px] font-medium text-[#111827]">
                  <td className="border-r border-white px-2 py-1.5">{payDate}</td>
                  <td className="border-r border-white px-2 py-1.5">{payType}</td>
                  <td className="px-2 py-1.5">{run.monthLabel}</td>
                </tr>
                <tr className="bg-[#6393C4] text-white">
                  <th className="border-r border-white px-2 py-1 font-semibold uppercase tracking-wide">
                    PAYROLL #
                  </th>
                  <th className="border-r border-white px-2 py-1 font-semibold uppercase tracking-wide">
                    SSNIT NUMBER
                  </th>
                  <th className="px-2 py-1 font-semibold uppercase tracking-wide">TAX CODE</th>
                </tr>
                <tr className="bg-[#E9EDF2] text-[11px] font-medium text-[#111827]">
                  <td className="border-r border-white px-2 py-1.5 font-mono">{item.staffNumber || '—'}</td>
                  <td className="border-r border-white px-2 py-1.5 font-mono">{ssnitNumber}</td>
                  <td className="px-2 py-1.5 font-mono">{taxCode}</td>
                </tr>
              </tbody>
            </table>

            <div className="mt-3 flex flex-wrap items-baseline gap-x-5 gap-y-1 text-[11px] text-[#111827]">
              <span className="font-bold">Payment Method:</span>
              <span>{payoutLabel}</span>
            </div>

            <table className="mt-2.5 w-full border-collapse text-center text-[10.5px] tabular-nums">
              <colgroup>
                <col className="w-1/2" />
                <col className="w-1/2" />
              </colgroup>
              <tbody>
                <tr className="bg-[#6393C4] text-white">
                  <th className="border-r border-white px-2 py-1 font-semibold uppercase tracking-wide">
                    DAYS WORKED
                  </th>
                  <th className="px-2 py-1 font-semibold uppercase tracking-wide">
                    DAYS LATE
                  </th>
                </tr>
                <tr className="bg-[#E9EDF2] text-[11px] font-medium text-[#111827]">
                  <td className="border-r border-white px-2 py-1.5">
                    {daysWorked} {daysWorked === 1 ? 'day' : 'days'}
                  </td>
                  <td className="px-2 py-1.5">
                    {daysLate} {daysLate === 1 ? 'day' : 'days'}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* EARNINGS Table */}
        <div className="mt-6">
          <table className="w-full table-fixed border-collapse text-[11.5px] tabular-nums">
            <colgroup>
              <col style={{ width: '46%' }} />
              <col style={{ width: '12%' }} />
              <col style={{ width: '14%' }} />
              <col style={{ width: '14%' }} />
              <col style={{ width: '14%' }} />
            </colgroup>
            <thead>
              <tr className="border-y border-[#4B5563]">
                <th className="bg-[#C7C9CC] px-2.5 py-1.5 text-left text-[10.5px] font-bold uppercase tracking-wide text-[#111827]">
                  EARNINGS
                </th>
                <th className="bg-[#C7C9CC] px-2 py-1.5 text-left text-[10.5px] font-bold uppercase tracking-wide text-[#111827]">
                  HOURS
                </th>
                <th className="bg-[#C7C9CC] px-2 py-1.5 text-right text-[10.5px] font-bold uppercase tracking-wide text-[#111827]">
                  RATE
                </th>
                <th className="bg-[#C7C9CC] px-2.5 py-1.5 text-right text-[10.5px] font-bold uppercase tracking-wide text-[#111827]">
                  CURRENT
                </th>
                <th className="bg-[#96999E] px-2.5 py-1.5 text-right text-[10.5px] font-bold uppercase tracking-wide text-white">
                  YTD
                </th>
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: earningsRowsCount }).map((_, idx) => {
                const row = currentEarnings[idx];
                const ytdVal = row
                  ? (earningYtdMap.get(normalizeLabelKey(row.label)) ?? row.amount)
                  : 0;
                return (
                  <tr key={idx} className="border-b border-[#D1D5DB]">
                    <td className="px-2.5 py-1.5 text-left text-[#111827]">
                      {row ? row.label : '\u00A0'}
                    </td>
                    <td className="px-2 py-1.5 text-left text-[#111827]">
                      {row?.hours !== undefined ? row.hours : ''}
                    </td>
                    <td className="px-2 py-1.5 text-right text-[#111827]">
                      {row?.rate !== undefined ? formatNumberOrDash(row.rate) : ''}
                    </td>
                    <td className="px-2.5 py-1.5 text-right text-[#111827]">
                      {row ? formatNumberOrDash(row.amount) : ''}
                    </td>
                    <td className="bg-[#EAECEF] px-2.5 py-1.5 text-right text-[#111827]">
                      {row ? formatNumberOrDash(ytdVal) : '-'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-y border-[#4B5563]">
                <td colSpan={2} className="bg-[#DCDFE3] px-2.5 py-1.5" />
                <td className="bg-[#DCDFE3] px-2 py-1.5 text-right text-[11.5px] font-bold uppercase text-[#111827]">
                  GROSS PAY
                </td>
                <td className="bg-[#DCDFE3] px-2.5 py-1.5 text-right text-[11.5px] font-bold text-[#111827]">
                  {formatTotalCurrency(currentGross, currency)}
                </td>
                <td className="bg-[#96999E] px-2.5 py-1.5 text-right text-[11.5px] font-bold text-white">
                  {formatTotalCurrency(grossYtd, currency)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* DEDUCTIONS Table */}
        <div className="mt-5">
          <table className="w-full table-fixed border-collapse text-[11.5px] tabular-nums">
            <colgroup>
              <col style={{ width: '72%' }} />
              <col style={{ width: '14%' }} />
              <col style={{ width: '14%' }} />
            </colgroup>
            <thead>
              <tr className="border-y border-[#4B5563]">
                <th className="bg-[#C7C9CC] px-2.5 py-1.5 text-left text-[10.5px] font-bold uppercase tracking-wide text-[#111827]">
                  DEDUCTIONS
                </th>
                <th className="bg-[#C7C9CC] px-2.5 py-1.5 text-right text-[10.5px] font-bold uppercase tracking-wide text-[#111827]">
                  CURRENT
                </th>
                <th className="bg-[#96999E] px-2.5 py-1.5 text-right text-[10.5px] font-bold uppercase tracking-wide text-white">
                  YTD
                </th>
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: deductionRowsCount }).map((_, idx) => {
                const row = currentDeductions[idx];
                const ytdVal = row
                  ? (deductionYtdMap.get(normalizeLabelKey(row.label)) ?? row.amount)
                  : 0;
                return (
                  <tr key={idx} className="border-b border-[#D1D5DB]">
                    <td className="px-2.5 py-1.5 text-left text-[#111827]">
                      {row ? row.label : '\u00A0'}
                    </td>
                    <td className="px-2.5 py-1.5 text-right text-[#111827]">
                      {row ? formatNumberOrDash(row.amount) : ''}
                    </td>
                    <td className="bg-[#EAECEF] px-2.5 py-1.5 text-right text-[#111827]">
                      {row ? formatNumberOrDash(ytdVal) : '-'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-y border-[#4B5563]">
                <td className="bg-[#DCDFE3] px-2.5 py-1.5 text-right text-[11.5px] font-bold uppercase text-[#111827]">
                  TOTAL DEDUCTIONS
                </td>
                <td className="bg-[#DCDFE3] px-2.5 py-1.5 text-right text-[11.5px] font-bold text-[#111827]">
                  {formatTotalCurrency(currentTotalDeductions, currency)}
                </td>
                <td className="bg-[#96999E] px-2.5 py-1.5 text-right text-[11.5px] font-bold text-white">
                  {formatTotalCurrency(totalDeductionsYtd, currency)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Right-Aligned NET PAY Summary Bar */}
        <div className="mt-4">
          <table className="w-full table-fixed border-collapse text-[12px] tabular-nums">
            <colgroup>
              <col style={{ width: '48%' }} />
              <col style={{ width: '24%' }} />
              <col style={{ width: '14%' }} />
              <col style={{ width: '14%' }} />
            </colgroup>
            <tbody>
              <tr>
                <td />
                <td className="border-y border-[#4B5563] bg-[#DCDFE3] px-2.5 py-1.5 text-right font-bold uppercase text-[#111827]">
                  NET PAY
                </td>
                <td className="border-y border-[#4B5563] bg-[#DCDFE3] px-2.5 py-1.5 text-right font-bold text-[#111827]">
                  {formatTotalCurrency(currentNetPay, currency)}
                </td>
                <td className="border-y border-[#4B5563] bg-[#96999E] px-2.5 py-1.5 text-right font-bold text-white">
                  {formatTotalCurrency(netPayYtd, currency)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Footer Contact Notice */}
        <div className="mt-10 text-center text-[11px] text-[#111827]">
          <p className="font-bold">If you have any questions about this payslip, please contact:</p>
          <p className="mt-0.5">{contactFooter}</p>
        </div>

        <div className="mt-7 flex items-center justify-between border-t border-[#E5E7EB] pt-2 text-[9.5px] text-[#6B7280]">
          <span>
            Voucher: {voucherNo} · Status: {run.status.toUpperCase()}
            {onProbation ? ' · Probation (SSNIT Exempt)' : ''}
          </span>
          <span>{companyName}</span>
        </div>
      </div>
    </div>
  );
}
