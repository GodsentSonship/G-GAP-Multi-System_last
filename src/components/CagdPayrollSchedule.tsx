import React from 'react';
import { formatMoney } from '../lib/format';
import type { Business, Employee, GlobalSettings, PayrollRun } from '../types/ggap';

interface CagdPayrollScheduleProps {
  run: PayrollRun;
  business?: Business | null;
  settings?: GlobalSettings | null;
  employees?: Employee[];
}

function numberToWordsGhana(amount: number, currency = 'GHS'): string {
  const ones = [
    '',
    'ONE',
    'TWO',
    'THREE',
    'FOUR',
    'FIVE',
    'SIX',
    'SEVEN',
    'EIGHT',
    'NINE',
    'TEN',
    'ELEVEN',
    'TWELVE',
    'THIRTEEN',
    'FOURTEEN',
    'FIFTEEN',
    'SIXTEEN',
    'SEVENTEEN',
    'EIGHTEEN',
    'NINETEEN',
  ];
  const tens = ['', '', 'TWENTY', 'THIRTY', 'FORTY', 'FIFTY', 'SIXTY', 'SEVENTY', 'EIGHTY', 'NINETY'];

  const convertHundreds = (n: number): string => {
    let out = '';
    if (n >= 100) {
      out += `${ones[Math.floor(n / 100)]} HUNDRED`;
      n %= 100;
      if (n > 0) out += ' AND ';
    }
    if (n >= 20) {
      out += tens[Math.floor(n / 10)];
      if (n % 10 > 0) out += `-${ones[n % 10]}`;
    } else if (n > 0) {
      out += ones[n];
    }
    return out;
  };

  const whole = Math.floor(Math.abs(amount));
  const pesewas = Math.round((Math.abs(amount) - whole) * 100);

  let words = '';
  if (whole === 0) {
    words = 'ZERO';
  } else {
    const millions = Math.floor(whole / 1_000_000);
    const thousands = Math.floor((whole % 1_000_000) / 1_000);
    const rest = whole % 1_000;
    const parts: string[] = [];
    if (millions > 0) parts.push(`${convertHundreds(millions)} MILLION`);
    if (thousands > 0) parts.push(`${convertHundreds(thousands)} THOUSAND`);
    if (rest > 0) parts.push(convertHundreds(rest));
    words = parts.join(', ');
  }

  const unitName = currency.toUpperCase() === 'GHS' ? 'GHANA CEDIS' : currency.toUpperCase();
  const subUnit = currency.toUpperCase() === 'GHS' ? 'PESEWAS' : 'CENTS';
  if (pesewas > 0) {
    return `${words} ${unitName} AND ${convertHundreds(pesewas)} ${subUnit} ONLY`;
  }
  return `${words} ${unitName} ONLY`;
}

export function CagdPayrollSchedule({
  run,
  business,
  settings,
  employees = [],
}: CagdPayrollScheduleProps) {
  const currency = business?.currency || 'GHS';
  const companyName = business?.name || settings?.groupName || "G'GAP ENTERPRISE";
  const logoUrl = business?.logoUrl || settings?.logoUrl || '';
  const voucherNo = run.voucherNo || `PV-${run.runDate.slice(0, 4)}-${run.id.slice(-4).toUpperCase()}`;

  const rows = run.items.map((item, idx) => {
    const emp = employees.find((e) => e.id === item.employeeId);
    const onProbation = Boolean(item.onProbation ?? emp?.onProbation);
    const basicSalary =
      item.basicSalary !== undefined ? Number(item.basicSalary) : Number(emp?.basicSalary ?? item.gross);
    const allowances =
      item.allowances !== undefined
        ? Number(item.allowances)
        : Math.max(0, Math.round((item.gross - basicSalary) * 100) / 100);
    const ssnitEmp = onProbation ? 0 : Number(item.ssnitEmployee || 0);
    const ssnitEr = onProbation ? 0 : Number(item.ssnitEmployer || 0);
    const paye = Number(item.paye || 0);
    const savings = Number(item.employeeSavings || 0);
    const otherDed = Number(item.otherDeductions || 0);
    const payoutMethod = item.payoutMethod || emp?.payoutMethod || 'momo';
    const payoutAccount =
      item.payoutAccount ||
      (payoutMethod === 'bank'
        ? [emp?.bankName, emp?.bankAccount].filter(Boolean).join(' · ') || 'Bank'
        : [emp?.momoNetwork || 'MTN', emp?.momoNumber || emp?.phone].filter(Boolean).join(' · ') || 'MoMo');

    return {
      sn: idx + 1,
      employeeId: item.employeeId,
      staffNumber: item.staffNumber,
      fullName: item.fullName,
      jobTitle: item.jobTitle || emp?.jobTitle || 'Staff',
      ssnitNumber: onProbation ? 'EXEMPT' : item.ssnitNumber || emp?.ssnitNumber || '—',
      onProbation,
      basicSalary,
      allowances,
      gross: Number(item.gross || 0),
      ssnitEmp,
      ssnitEr,
      paye,
      savings,
      otherDed,
      netPay: Number(item.netPay || 0),
      payoutMethod,
      payoutAccount,
    };
  });

  const sumBasic = rows.reduce((s, r) => s + r.basicSalary, 0);
  const sumAllow = rows.reduce((s, r) => s + r.allowances, 0);
  const sumGross = rows.reduce((s, r) => s + r.gross, 0);
  const sumSsnitEmp = rows.reduce((s, r) => s + r.ssnitEmp, 0);
  const sumSsnitEr = rows.reduce((s, r) => s + r.ssnitEr, 0);
  const sumSsnitTotal = Math.round((sumSsnitEmp + sumSsnitEr) * 100) / 100;
  const eligibleBasic = rows
    .filter((r) => !r.onProbation && r.ssnitEmp > 0)
    .reduce((s, r) => s + r.basicSalary, 0);
  const tier1Ssnit = Math.round(eligibleBasic * 0.135 * 100) / 100;
  const tier2Trustee = Math.max(0, Math.round((sumSsnitTotal - tier1Ssnit) * 100) / 100);

  const sumPaye = rows.reduce((s, r) => s + r.paye, 0);
  const sumSavings = rows.reduce((s, r) => s + r.savings, 0);
  const sumOtherDed = rows.reduce((s, r) => s + r.otherDed, 0);
  const sumNet = rows.reduce((s, r) => s + r.netPay, 0);
  const totalEmployerCost = Math.round((sumGross + sumSsnitEr) * 100) / 100;

  const probationCount = rows.filter((r) => r.onProbation).length;
  const ssnitEligibleCount = rows.filter((r) => !r.onProbation && r.ssnitEmp > 0).length;

  const addressLine = [
    business?.address || settings?.address,
    business?.district,
    business?.region ? `${business.region} Region` : '',
  ]
    .filter(Boolean)
    .join(', ');

  const contactLine = [
    business?.phone || settings?.phone ? `Tel: ${business?.phone || settings?.phone}` : '',
    business?.email || settings?.email ? `${business?.email || settings?.email}` : '',
    business?.taxId ? `TIN: ${business.taxId}` : '',
    business?.registrationNumber ? `Reg: ${business.registrationNumber}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const statusText =
    run.status === 'paid'
      ? `PAID${run.paidDate ? ` (${run.paidDate})` : ''}`
      : run.status.toUpperCase();

  const initials = companyName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('') || 'GG';

  return (
    <div className="overflow-x-auto pb-2 print:overflow-visible print:pb-0">
      <div className="cagd-payroll-sheet relative mx-auto flex min-h-[190mm] w-full min-w-[960px] max-w-[297mm] flex-col justify-between overflow-hidden rounded-sm border border-[#CBD5E1] bg-white px-7 py-6 text-[#1E2F42] shadow-[0_6px_26px_rgba(15,23,42,0.08)] print:min-w-0">
        {/* Centered Business Logo Watermark */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 flex items-center justify-center select-none"
        >
          {logoUrl ? (
            <img
              src={logoUrl}
              alt=""
              referrerPolicy="no-referrer"
              className="h-[310px] w-[310px] object-contain opacity-[0.075]"
            />
          ) : (
            <svg
              viewBox="0 0 240 240"
              className="h-[300px] w-[300px] text-[#1E2F42] opacity-[0.055]"
              fill="none"
            >
              <circle cx="120" cy="120" r="106" stroke="currentColor" strokeWidth="5" />
              <circle cx="120" cy="120" r="92" stroke="currentColor" strokeWidth="1.5" strokeDasharray="5 5" />
              <text
                x="120"
                y="134"
                textAnchor="middle"
                fill="currentColor"
                fontSize="58"
                fontWeight="800"
                letterSpacing="4"
              >
                {initials}
              </text>
            </svg>
          )}
        </div>

        {/* Top Header + Ledger Body */}
        <div className="relative z-10 space-y-5">
          {/* Title & Business Logo Row */}
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt={`${companyName} logo`}
                  referrerPolicy="no-referrer"
                  className="h-12 w-12 shrink-0 rounded-xs object-contain"
                />
              ) : (
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xs bg-[#1E2F42] text-sm font-bold tracking-wider text-white">
                  {initials}
                </div>
              )}
              <div>
                <h1 className="text-[20px] font-extrabold uppercase tracking-[0.04em] text-[#1E2F42] leading-tight">
                  SALARIES &amp; WAGES PAYROLL SCHEDULE
                </h1>
                {addressLine && (
                  <p className="text-[11px] text-[#475569]">{addressLine}</p>
                )}
              </div>
            </div>

            <div className="text-right text-[11px] text-[#475569] tabular-nums">
              <div className="font-semibold text-[#1E2F42] uppercase tracking-wider">
                {statusText}
              </div>
              <div>Run Date: {run.runDate}</div>
            </div>
          </div>

          {/* Template-Style Two-Column Underlined Metadata Strip */}
          <div className="grid grid-cols-2 gap-x-10 gap-y-2.5 text-[11.5px]">
            <div className="flex items-baseline gap-3">
              <span className="w-32 shrink-0 font-medium text-[#334155]">Company Name:</span>
              <span className="flex-1 border-b border-[#CBD5E1] pb-0.5 font-semibold text-[#0F172A]">
                {companyName}
              </span>
            </div>
            <div className="flex items-baseline gap-3">
              <span className="w-36 shrink-0 font-medium text-[#334155]">Voucher Number:</span>
              <span className="flex-1 border-b border-[#CBD5E1] pb-0.5 font-mono font-semibold text-[#0F172A]">
                {voucherNo}
              </span>
            </div>
            <div className="flex items-baseline gap-3">
              <span className="w-32 shrink-0 font-medium text-[#334155]">Pay Period:</span>
              <span className="flex-1 border-b border-[#CBD5E1] pb-0.5 font-semibold text-[#0F172A]">
                {run.monthLabel}
              </span>
            </div>
            <div className="flex items-baseline gap-3">
              <span className="w-36 shrink-0 font-medium text-[#334155]">Account Description:</span>
              <span className="flex-1 border-b border-[#CBD5E1] pb-0.5 text-[#0F172A] tabular-nums">
                Salaries &amp; Wages ({currency}) · {rows.length} Staff ({ssnitEligibleCount} SSNIT,{' '}
                {probationCount} Probation)
              </span>
            </div>
          </div>

          {/* Crisp Dark-Navy Divider Rule (Matches Template) */}
          <div className="border-b-[1.5px] border-[#1E2F42]" />

          {/* Clean A4 Landscape Payroll Table */}
          <div className="pt-1">
            <table className="w-full border-collapse text-[11px] tabular-nums">
              <thead>
                <tr className="bg-[#1E2F42] text-[9.5px] font-bold uppercase tracking-wider text-white">
                  <th className="border-r border-[#33485E] px-2 py-2.5 text-center w-8">S/N</th>
                  <th className="border-r border-[#33485E] px-2.5 py-2.5 text-left min-w-[170px]">
                    Employee / Staff ID
                  </th>
                  <th className="border-r border-[#33485E] px-2 py-2.5 text-left whitespace-nowrap">
                    SSNIT No.
                  </th>
                  <th className="border-r border-[#33485E] px-2 py-2.5 text-right whitespace-nowrap">
                    Basic Pay
                  </th>
                  <th className="border-r border-[#33485E] px-2 py-2.5 text-right whitespace-nowrap">
                    Allowances
                  </th>
                  <th className="border-r border-[#33485E] px-2 py-2.5 text-right whitespace-nowrap">
                    Gross Pay
                  </th>
                  <th className="border-r border-[#33485E] px-2 py-2.5 text-right whitespace-nowrap">
                    SSNIT 5.5%
                  </th>
                  <th className="border-r border-[#33485E] px-2 py-2.5 text-right whitespace-nowrap">
                    PAYE Tax
                  </th>
                  <th className="border-r border-[#33485E] px-2 py-2.5 text-right whitespace-nowrap">
                    Savings
                  </th>
                  <th className="border-r border-[#33485E] px-2 py-2.5 text-right whitespace-nowrap">
                    Other Ded.
                  </th>
                  <th className="border-r border-[#33485E] px-2.5 py-2.5 text-right whitespace-nowrap">
                    Net Pay ({currency})
                  </th>
                  <th className="border-r border-[#33485E] px-2 py-2.5 text-right whitespace-nowrap">
                    Er SSNIT 13%
                  </th>
                  <th className="px-2.5 py-2.5 text-left min-w-[120px]">Payout Account</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr
                    key={r.employeeId}
                    className="border-b border-[#E2E8F0] bg-white/65"
                  >
                    <td className="border-r border-[#E2E8F0] px-2 py-2 text-center font-mono text-[10px] text-[#475569]">
                      {r.sn}
                    </td>
                    <td className="border-r border-[#E2E8F0] px-2.5 py-2">
                      <div className="font-semibold text-[#0F172A] leading-snug">
                        {r.fullName}
                      </div>
                      <div className="text-[9.5px] text-[#64748B]">
                        <span className="font-mono">{r.staffNumber}</span>
                        {' · '}
                        <span>{r.jobTitle}</span>
                        {r.onProbation && (
                          <span className="font-semibold text-amber-700"> · Probation</span>
                        )}
                      </div>
                    </td>
                    <td className="border-r border-[#E2E8F0] px-2 py-2 font-mono text-[10px] text-[#334155] whitespace-nowrap">
                      {r.onProbation ? (
                        <span className="text-amber-700 font-semibold">EXEMPT</span>
                      ) : (
                        r.ssnitNumber
                      )}
                    </td>
                    <td className="border-r border-[#E2E8F0] px-2 py-2 text-right font-mono">
                      {r.basicSalary.toFixed(2)}
                    </td>
                    <td className="border-r border-[#E2E8F0] px-2 py-2 text-right font-mono">
                      {r.allowances.toFixed(2)}
                    </td>
                    <td className="border-r border-[#E2E8F0] px-2 py-2 text-right font-mono font-medium text-[#0F172A]">
                      {r.gross.toFixed(2)}
                    </td>
                    <td className="border-r border-[#E2E8F0] px-2 py-2 text-right font-mono text-[#334155]">
                      {r.ssnitEmp.toFixed(2)}
                    </td>
                    <td className="border-r border-[#E2E8F0] px-2 py-2 text-right font-mono text-[#334155]">
                      {r.paye.toFixed(2)}
                    </td>
                    <td className="border-r border-[#E2E8F0] px-2 py-2 text-right font-mono text-[#334155]">
                      {r.savings.toFixed(2)}
                    </td>
                    <td className="border-r border-[#E2E8F0] px-2 py-2 text-right font-mono text-[#334155]">
                      {r.otherDed.toFixed(2)}
                    </td>
                    <td className="border-r border-[#E2E8F0] px-2.5 py-2 text-right font-mono font-bold text-[#1E2F42]">
                      {r.netPay.toFixed(2)}
                    </td>
                    <td className="border-r border-[#E2E8F0] px-2 py-2 text-right font-mono text-[#475569]">
                      {r.ssnitEr.toFixed(2)}
                    </td>
                    <td className="px-2.5 py-2 text-[9.5px] text-[#334155]">
                      <span className="font-semibold uppercase">
                        {r.payoutMethod === 'bank' ? 'Bank' : 'MoMo'}:
                      </span>{' '}
                      <span className="font-mono">{r.payoutAccount}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-[1.5px] border-b-[1.5px] border-[#1E2F42] bg-[#EBF0F4]/95 font-mono text-[10.5px] font-bold text-[#1E2F42]">
                  <td colSpan={3} className="border-r border-[#CBD5E1] px-2.5 py-2.5 font-sans font-bold">
                    Total / Payroll Summary ({rows.length} Staff)
                  </td>
                  <td className="border-r border-[#CBD5E1] px-2 py-2.5 text-right">
                    {sumBasic.toFixed(2)}
                  </td>
                  <td className="border-r border-[#CBD5E1] px-2 py-2.5 text-right">
                    {sumAllow.toFixed(2)}
                  </td>
                  <td className="border-r border-[#CBD5E1] px-2 py-2.5 text-right">
                    {sumGross.toFixed(2)}
                  </td>
                  <td className="border-r border-[#CBD5E1] px-2 py-2.5 text-right">
                    {sumSsnitEmp.toFixed(2)}
                  </td>
                  <td className="border-r border-[#CBD5E1] px-2 py-2.5 text-right">
                    {sumPaye.toFixed(2)}
                  </td>
                  <td className="border-r border-[#CBD5E1] px-2 py-2.5 text-right">
                    {sumSavings.toFixed(2)}
                  </td>
                  <td className="border-r border-[#CBD5E1] px-2 py-2.5 text-right">
                    {sumOtherDed.toFixed(2)}
                  </td>
                  <td className="border-r border-[#CBD5E1] px-2.5 py-2.5 text-right font-extrabold">
                    {sumNet.toFixed(2)}
                  </td>
                  <td className="border-r border-[#CBD5E1] px-2 py-2.5 text-right">
                    {sumSsnitEr.toFixed(2)}
                  </td>
                  <td className="px-2.5 py-2.5 font-sans text-[9.5px] font-normal text-[#475569]">
                    * Probation exempt from SSNIT
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Quiet Statutory & Net-in-Words Line */}
          <div className="cagd-page-break-avoid flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 text-[10.5px] text-[#475569]">
            <div>
              <span className="font-semibold text-[#1E2F42]">Net Payable in Words:</span>{' '}
              <span className="font-medium text-[#0F172A]">
                {numberToWordsGhana(sumNet, currency)}
              </span>
            </div>
            <div className="font-mono text-[10px] tabular-nums">
              SSNIT 18.5%: {formatMoney(sumSsnitTotal, currency)} (T1 {tier1Ssnit.toFixed(2)} / T2{' '}
              {tier2Trustee.toFixed(2)}) · Total Cost: {formatMoney(totalEmployerCost, currency)}
            </div>
          </div>
        </div>

        {/* Bottom Signature Lines (Matching Template Clean Underline Style) */}
        <div className="cagd-page-break-avoid relative z-10 mt-10 space-y-4">
          <div className="grid grid-cols-3 gap-10 text-[10.5px] text-[#475569]">
            <div>
              <div className="h-7 border-b border-[#94A3B8]" />
              <div className="mt-1.5 font-medium text-[#334155]">
                Prepared By (Payroll Clerk / Accountant)
              </div>
              <div className="text-[9.5px] text-[#64748B]">Date: {run.runDate}</div>
            </div>
            <div>
              <div className="h-7 border-b border-[#94A3B8]" />
              <div className="mt-1.5 font-medium text-[#334155]">
                Checked By (Finance / Internal Audit)
              </div>
              <div className="text-[9.5px] text-[#64748B]">Date: ____ / ____ / 20____</div>
            </div>
            <div>
              <div className="flex h-7 items-end border-b border-[#94A3B8] pb-1 text-[10px] font-medium text-[#1E2F42]">
                {run.paidBy ? run.paidBy : ''}
              </div>
              <div className="mt-1.5 font-medium text-[#334155]">
                Approved By (CEO / Managing Director)
              </div>
              <div className="text-[9.5px] text-[#64748B]">
                Date: {run.paidDate || '____ / ____ / 20____'}
              </div>
            </div>
          </div>

          {contactLine && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] pt-2 text-[9.5px] text-[#64748B]">
              <span>{contactLine}</span>
              <span className="font-mono">
                {voucherNo} · {run.monthLabel}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
