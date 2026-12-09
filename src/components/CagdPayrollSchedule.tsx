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
    const totalDed = Math.round((ssnitEmp + paye + savings + otherDed) * 100) / 100;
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
      totalDed,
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
  // Standard Ghana SSNIT 18.5% split: 13.5% Tier 1 (SSNIT) & 5.0% Tier 2 (Approved Trustee)
  const eligibleBasic = rows.filter((r) => !r.onProbation && r.ssnitEmp > 0).reduce((s, r) => s + r.basicSalary, 0);
  const tier1Ssnit = Math.round(eligibleBasic * 0.135 * 100) / 100;
  const tier2Trustee = Math.max(0, Math.round((sumSsnitTotal - tier1Ssnit) * 100) / 100);

  const sumPaye = rows.reduce((s, r) => s + r.paye, 0);
  const sumSavings = rows.reduce((s, r) => s + r.savings, 0);
  const sumOtherDed = rows.reduce((s, r) => s + r.otherDed, 0);
  const sumTotalDed = rows.reduce((s, r) => s + r.totalDed, 0);
  const sumNet = rows.reduce((s, r) => s + r.netPay, 0);
  const totalEmployerCost = Math.round((sumGross + sumSsnitEr) * 100) / 100;

  const probationCount = rows.filter((r) => r.onProbation).length;
  const ssnitEligibleCount = rows.filter((r) => !r.onProbation && r.ssnitEmp > 0).length;

  const addressLine = [
    business?.address || settings?.address,
    business?.district,
    business?.region ? `${business.region} Region` : '',
    'Ghana',
  ]
    .filter(Boolean)
    .join(', ');

  const gpsCode = business?.ghanaPostGps || settings?.ghanaPostGps || '';
  const contactLine = [
    business?.phone || settings?.phone ? `Tel: ${business?.phone || settings?.phone}` : '',
    business?.email || settings?.email ? `Email: ${business?.email || settings?.email}` : '',
    business?.website ? `Web: ${business.website}` : '',
  ]
    .filter(Boolean)
    .join('  |  ');

  const regLine = [
    business?.registrationNumber ? `Reg. No: ${business.registrationNumber}` : '',
    business?.taxId ? `GRA TIN: ${business.taxId}` : '',
    gpsCode ? `GPS: ${gpsCode}` : '',
  ]
    .filter(Boolean)
    .join('  |  ');

  const payePaid = Number(run.payePaidAmount || 0);
  const payeBal = Math.max(0, Math.round((sumPaye - payePaid) * 100) / 100);
  const ssnitPaid = Number(run.ssnitPaidAmount || 0);
  const ssnitBal = Math.max(0, Math.round((sumSsnitTotal - ssnitPaid) * 100) / 100);

  return (
    <div className="cagd-payroll-sheet rounded-lg border-2 border-slate-800 bg-white text-slate-900 shadow-sm p-5 sm:p-7 space-y-4">
      {/* Top Official CAGD-Style Letterhead */}
      <div className="border-b-2 border-slate-900 pb-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-4">
            {logoUrl ? (
              <img
                src={logoUrl}
                alt={`${companyName} logo`}
                className="size-16 shrink-0 rounded-sm border border-slate-300 bg-white p-1 object-contain"
              />
            ) : (
              <div className="flex size-16 shrink-0 items-center justify-center rounded-sm border-2 border-slate-900 bg-slate-900 text-xl font-extrabold tracking-tight text-white">
                {companyName.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="space-y-0.5">
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-600">
                Payroll &amp; Emoluments Division · Statutory Master Register
              </p>
              <h1 className="text-xl font-extrabold uppercase tracking-tight text-slate-950 sm:text-2xl">
                {companyName}
              </h1>
              {business?.tradingName && business.tradingName !== business.name && (
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                  Trading as: {business.tradingName}
                </p>
              )}
              {business?.slogan && (
                <p className="text-[11px] italic text-slate-600">{business.slogan}</p>
              )}
              {addressLine && <p className="text-[11px] text-slate-700">{addressLine}</p>}
              {contactLine && <p className="text-[10.5px] text-slate-600">{contactLine}</p>}
              {regLine && (
                <p className="font-mono text-[10.5px] font-semibold text-slate-800">{regLine}</p>
              )}
            </div>
          </div>

          {/* Right-side Official Document Stamp Box */}
          <div className="shrink-0 rounded-xs border border-slate-900 bg-slate-50 px-3.5 py-2.5 text-[11px] min-w-[230px]">
            <div className="border-b border-slate-400 pb-1 text-center text-[10px] font-extrabold uppercase tracking-widest text-slate-900">
              Payment Voucher Control
            </div>
            <dl className="mt-1.5 space-y-1 font-mono text-[10.5px]">
              <div className="flex justify-between gap-3">
                <dt className="text-slate-600">VOUCHER NO:</dt>
                <dd className="font-bold text-slate-950">{voucherNo}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-600">PAY PERIOD:</dt>
                <dd className="font-bold uppercase text-slate-950">{run.monthLabel}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-600">RUN DATE:</dt>
                <dd className="font-semibold text-slate-900">{run.runDate}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-600">CURRENCY:</dt>
                <dd className="font-semibold text-slate-900">{currency}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-600">STATUS:</dt>
                <dd
                  className={`font-extrabold uppercase ${
                    run.status === 'paid'
                      ? 'text-emerald-800'
                      : run.status === 'approved'
                        ? 'text-blue-800'
                        : 'text-slate-700'
                  }`}
                >
                  {run.status === 'paid'
                    ? `PAID${run.paidDate ? ` (${run.paidDate})` : ''}`
                    : run.status}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </div>

      {/* Official Document Banner */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900 px-3.5 py-2 text-white">
        <div className="text-xs font-extrabold uppercase tracking-[0.14em]">
          Master Payroll Schedule &amp; Salary Payment Voucher — {run.monthLabel}
        </div>
        <div className="font-mono text-[10.5px] text-slate-200">
          STAFF: {rows.length} TOTAL · {ssnitEligibleCount} SSNIT ELIGIBLE · {probationCount}{' '}
          PROBATION (NO SSNIT)
        </div>
      </div>

      {/* Executive Summary Strip */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        <div className="border border-slate-400 bg-slate-50 px-2.5 py-2">
          <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-600">
            Gross Emoluments
          </div>
          <div className="mt-0.5 font-mono text-xs font-extrabold tabular-nums text-slate-950">
            {formatMoney(sumGross, currency)}
          </div>
        </div>
        <div className="border border-slate-400 bg-slate-50 px-2.5 py-2">
          <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-600">
            SSNIT Emp (5.5%)
          </div>
          <div className="mt-0.5 font-mono text-xs font-extrabold tabular-nums text-slate-950">
            {formatMoney(sumSsnitEmp, currency)}
          </div>
        </div>
        <div className="border border-slate-400 bg-slate-50 px-2.5 py-2">
          <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-600">
            SSNIT Er (13.0%)
          </div>
          <div className="mt-0.5 font-mono text-xs font-extrabold tabular-nums text-slate-950">
            {formatMoney(sumSsnitEr, currency)}
          </div>
        </div>
        <div className="border border-slate-400 bg-slate-50 px-2.5 py-2">
          <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-600">
            Total SSNIT (18.5%)
          </div>
          <div className="mt-0.5 font-mono text-xs font-extrabold tabular-nums text-slate-950">
            {formatMoney(sumSsnitTotal, currency)}
          </div>
        </div>
        <div className="border border-slate-400 bg-slate-50 px-2.5 py-2">
          <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-600">
            GRA PAYE Tax
          </div>
          <div className="mt-0.5 font-mono text-xs font-extrabold tabular-nums text-slate-950">
            {formatMoney(sumPaye, currency)}
          </div>
        </div>
        <div className="border border-slate-400 bg-slate-50 px-2.5 py-2">
          <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-600">
            Staff Savings
          </div>
          <div className="mt-0.5 font-mono text-xs font-extrabold tabular-nums text-slate-950">
            {formatMoney(sumSavings, currency)}
          </div>
        </div>
        <div className="border-2 border-slate-900 bg-emerald-50 px-2.5 py-2">
          <div className="text-[9.5px] font-extrabold uppercase tracking-wider text-emerald-900">
            Total Net Pay
          </div>
          <div className="mt-0.5 font-mono text-xs font-black tabular-nums text-emerald-950">
            {formatMoney(sumNet, currency)}
          </div>
        </div>
      </div>

      {/* Main CAGD-Style Payroll Register Table */}
      <div className="overflow-x-auto border border-slate-900">
        <table className="w-full border-collapse text-[11px]">
          <thead>
            <tr className="bg-slate-200 text-[9.5px] font-extrabold uppercase tracking-wide text-slate-900">
              <th className="border border-slate-600 px-1.5 py-2 text-center w-8">S/N</th>
              <th className="border border-slate-600 px-2 py-2 text-left min-w-[165px]">
                Staff ID / Full Name / Grade
              </th>
              <th className="border border-slate-600 px-1.5 py-2 text-left whitespace-nowrap">
                SSNIT No.
              </th>
              <th className="border border-slate-600 px-1.5 py-2 text-right whitespace-nowrap">
                Basic Pay
              </th>
              <th className="border border-slate-600 px-1.5 py-2 text-right whitespace-nowrap">
                Allowances
              </th>
              <th className="border border-slate-600 px-1.5 py-2 text-right whitespace-nowrap bg-slate-300/70">
                Gross Pay
              </th>
              <th className="border border-slate-600 px-1.5 py-2 text-right whitespace-nowrap">
                SSNIT Emp
                <span className="block text-[8.5px] font-semibold">(5.5%)</span>
              </th>
              <th className="border border-slate-600 px-1.5 py-2 text-right whitespace-nowrap">
                GRA PAYE
                <span className="block text-[8.5px] font-semibold">(Tax)</span>
              </th>
              <th className="border border-slate-600 px-1.5 py-2 text-right whitespace-nowrap">
                Staff
                <span className="block text-[8.5px] font-semibold">Savings</span>
              </th>
              <th className="border border-slate-600 px-1.5 py-2 text-right whitespace-nowrap">
                Other
                <span className="block text-[8.5px] font-semibold">Ded.</span>
              </th>
              <th className="border border-slate-600 px-1.5 py-2 text-right whitespace-nowrap bg-slate-300/70">
                Total
                <span className="block text-[8.5px] font-semibold">Ded.</span>
              </th>
              <th className="border border-slate-600 px-2 py-2 text-right whitespace-nowrap bg-emerald-100 text-emerald-950">
                Net Pay
                <span className="block text-[8.5px] font-bold">({currency})</span>
              </th>
              <th className="border border-slate-600 px-1.5 py-2 text-right whitespace-nowrap">
                SSNIT Er
                <span className="block text-[8.5px] font-semibold">(13.0%)</span>
              </th>
              <th className="border border-slate-600 px-2 py-2 text-left min-w-[120px]">
                Payout Account / Mode
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.employeeId} className={i % 2 === 1 ? 'bg-slate-50/90' : 'bg-white'}>
                <td className="border border-slate-400 px-1.5 py-1.5 text-center font-mono text-[10px]">
                  {r.sn}
                </td>
                <td className="border border-slate-400 px-2 py-1.5">
                  <div className="font-bold uppercase leading-tight text-slate-950">
                    {r.fullName}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[9.5px] text-slate-600">
                    <span className="font-mono font-semibold text-slate-800">{r.staffNumber}</span>
                    <span>·</span>
                    <span>{r.jobTitle}</span>
                    {r.onProbation && (
                      <span className="border border-amber-700 bg-amber-100 px-1 text-[8.5px] font-bold uppercase text-amber-900">
                        Probation
                      </span>
                    )}
                  </div>
                </td>
                <td className="border border-slate-400 px-1.5 py-1.5 font-mono text-[10px] text-slate-700 whitespace-nowrap">
                  {r.onProbation ? (
                    <span className="font-semibold text-amber-800">EXEMPT</span>
                  ) : (
                    r.ssnitNumber
                  )}
                </td>
                <td className="border border-slate-400 px-1.5 py-1.5 text-right font-mono tabular-nums">
                  {r.basicSalary.toFixed(2)}
                </td>
                <td className="border border-slate-400 px-1.5 py-1.5 text-right font-mono tabular-nums">
                  {r.allowances.toFixed(2)}
                </td>
                <td className="border border-slate-400 bg-slate-100/80 px-1.5 py-1.5 text-right font-mono font-semibold tabular-nums">
                  {r.gross.toFixed(2)}
                </td>
                <td className="border border-slate-400 px-1.5 py-1.5 text-right font-mono tabular-nums">
                  {r.onProbation ? (
                    <span className="text-[9.5px] text-slate-500">0.00*</span>
                  ) : (
                    r.ssnitEmp.toFixed(2)
                  )}
                </td>
                <td className="border border-slate-400 px-1.5 py-1.5 text-right font-mono tabular-nums">
                  {r.paye.toFixed(2)}
                </td>
                <td className="border border-slate-400 px-1.5 py-1.5 text-right font-mono tabular-nums">
                  {r.savings.toFixed(2)}
                </td>
                <td className="border border-slate-400 px-1.5 py-1.5 text-right font-mono tabular-nums">
                  {r.otherDed.toFixed(2)}
                </td>
                <td className="border border-slate-400 bg-slate-100/80 px-1.5 py-1.5 text-right font-mono font-semibold tabular-nums">
                  {r.totalDed.toFixed(2)}
                </td>
                <td className="border border-slate-400 bg-emerald-50/70 px-2 py-1.5 text-right font-mono font-extrabold tabular-nums text-emerald-950">
                  {r.netPay.toFixed(2)}
                </td>
                <td className="border border-slate-400 px-1.5 py-1.5 text-right font-mono tabular-nums">
                  {r.onProbation ? (
                    <span className="text-[9.5px] text-slate-500">0.00*</span>
                  ) : (
                    r.ssnitEr.toFixed(2)
                  )}
                </td>
                <td className="border border-slate-400 px-2 py-1.5 text-[9.5px] text-slate-700">
                  <span className="font-semibold uppercase text-slate-900">
                    {r.payoutMethod === 'bank' ? 'BANK' : 'MOMO'}:
                  </span>{' '}
                  <span className="font-mono">{r.payoutAccount}</span>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="bg-slate-900 font-mono text-[10.5px] font-extrabold text-white">
              <td colSpan={3} className="border border-slate-900 px-2 py-2 uppercase tracking-wider">
                Grand Total ({rows.length} Staff)
              </td>
              <td className="border border-slate-700 px-1.5 py-2 text-right tabular-nums">
                {sumBasic.toFixed(2)}
              </td>
              <td className="border border-slate-700 px-1.5 py-2 text-right tabular-nums">
                {sumAllow.toFixed(2)}
              </td>
              <td className="border border-slate-700 px-1.5 py-2 text-right tabular-nums">
                {sumGross.toFixed(2)}
              </td>
              <td className="border border-slate-700 px-1.5 py-2 text-right tabular-nums">
                {sumSsnitEmp.toFixed(2)}
              </td>
              <td className="border border-slate-700 px-1.5 py-2 text-right tabular-nums">
                {sumPaye.toFixed(2)}
              </td>
              <td className="border border-slate-700 px-1.5 py-2 text-right tabular-nums">
                {sumSavings.toFixed(2)}
              </td>
              <td className="border border-slate-700 px-1.5 py-2 text-right tabular-nums">
                {sumOtherDed.toFixed(2)}
              </td>
              <td className="border border-slate-700 px-1.5 py-2 text-right tabular-nums">
                {sumTotalDed.toFixed(2)}
              </td>
              <td className="border border-slate-700 bg-emerald-800 px-2 py-2 text-right tabular-nums text-white">
                {sumNet.toFixed(2)}
              </td>
              <td className="border border-slate-700 px-1.5 py-2 text-right tabular-nums">
                {sumSsnitEr.toFixed(2)}
              </td>
              <td className="border border-slate-900 px-2 py-2 text-[9px] font-normal text-slate-300">
                * Probation = SSNIT Exempt
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Amount in Words Strip */}
      <div className="border border-slate-700 bg-slate-50 px-3 py-2 text-[10.5px]">
        <span className="font-extrabold uppercase tracking-wider text-slate-700">
          Net Amount Payable in Words:{' '}
        </span>
        <span className="font-mono font-bold text-slate-950">
          {numberToWordsGhana(sumNet, currency)}
        </span>
      </div>

      {/* Statutory & Employer Cost Reconciliation (3 Boxes) */}
      <div className="cagd-page-break-avoid grid grid-cols-1 gap-3 md:grid-cols-3 text-[10.5px]">
        {/* GRA PAYE */}
        <div className="border border-slate-600">
          <div className="border-b border-slate-600 bg-slate-100 px-2.5 py-1.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-900">
            A. GRA PAYE Tax Summary
          </div>
          <dl className="divide-y divide-slate-200 px-2.5 py-1 font-mono">
            <div className="flex justify-between py-1">
              <dt className="text-slate-600">PAYE Withheld:</dt>
              <dd className="font-bold">{formatMoney(sumPaye, currency)}</dd>
            </div>
            <div className="flex justify-between py-1">
              <dt className="text-slate-600">Amount Remitted:</dt>
              <dd className="font-bold text-emerald-800">{formatMoney(payePaid, currency)}</dd>
            </div>
            <div className="flex justify-between py-1">
              <dt className="text-slate-600">Balance Due (15th):</dt>
              <dd className="font-bold">{formatMoney(payeBal, currency)}</dd>
            </div>
            <div className="flex justify-between py-1 text-[9.5px]">
              <dt className="text-slate-600">Status / Ref:</dt>
              <dd className="font-bold uppercase">
                {sumPaye <= 0
                  ? 'NIL'
                  : run.payeStatus === 'paid'
                    ? `PAID · ${run.payePaymentRef || ''}`
                    : run.payeStatus === 'partial'
                      ? 'PARTIAL'
                      : 'UNPAID'}
              </dd>
            </div>
          </dl>
        </div>

        {/* SSNIT */}
        <div className="border border-slate-600">
          <div className="border-b border-slate-600 bg-slate-100 px-2.5 py-1.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-900">
            B. SSNIT Statutory Summary (18.5%)
          </div>
          <dl className="divide-y divide-slate-200 px-2.5 py-1 font-mono">
            <div className="flex justify-between py-1">
              <dt className="text-slate-600">Emp (5.5%) + Er (13%):</dt>
              <dd className="font-bold">{formatMoney(sumSsnitTotal, currency)}</dd>
            </div>
            <div className="flex justify-between py-1 text-[9.5px]">
              <dt className="text-slate-600">Tier 1 (13.5%) / Tier 2 (5%):</dt>
              <dd>
                {tier1Ssnit.toFixed(2)} / {tier2Trustee.toFixed(2)}
              </dd>
            </div>
            <div className="flex justify-between py-1">
              <dt className="text-slate-600">Balance Due (14th):</dt>
              <dd className="font-bold">{formatMoney(ssnitBal, currency)}</dd>
            </div>
            <div className="flex justify-between py-1 text-[9.5px]">
              <dt className="text-slate-600">Status / Ref:</dt>
              <dd className="font-bold uppercase">
                {sumSsnitTotal <= 0
                  ? 'NIL'
                  : run.ssnitStatus === 'paid'
                    ? `PAID · ${run.ssnitPaymentRef || ''}`
                    : 'PENDING CEO'}
              </dd>
            </div>
          </dl>
        </div>

        {/* Total Employer Cost */}
        <div className="border border-slate-600">
          <div className="border-b border-slate-600 bg-slate-100 px-2.5 py-1.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-900">
            C. Total Payroll Cost Reconciliation
          </div>
          <dl className="divide-y divide-slate-200 px-2.5 py-1 font-mono">
            <div className="flex justify-between py-1">
              <dt className="text-slate-600">Total Gross Pay:</dt>
              <dd className="font-bold">{formatMoney(sumGross, currency)}</dd>
            </div>
            <div className="flex justify-between py-1">
              <dt className="text-slate-600">Add Employer SSNIT (13%):</dt>
              <dd className="font-bold">{formatMoney(sumSsnitEr, currency)}</dd>
            </div>
            <div className="flex justify-between py-1">
              <dt className="text-slate-600">Staff Savings Held:</dt>
              <dd className="font-bold">{formatMoney(sumSavings, currency)}</dd>
            </div>
            <div className="flex justify-between py-1 bg-slate-100 px-1 -mx-1">
              <dt className="font-extrabold text-slate-900">Total Employer Cost:</dt>
              <dd className="font-extrabold text-slate-950">
                {formatMoney(totalEmployerCost, currency)}
              </dd>
            </div>
          </dl>
        </div>
      </div>

      {/* Certification Statement */}
      <p className="text-[9.5px] leading-relaxed text-slate-700 border-t border-slate-300 pt-2">
        <span className="font-bold uppercase text-slate-900">Certification:</span> I certify that
        the salaries, allowances, statutory deductions (SSNIT &amp; GRA PAYE), and staff savings
        listed on this Master Payroll Schedule for <span className="font-semibold">{run.monthLabel}</span>{' '}
        are correct, duly authorized, and payable only to bona fide employees of{' '}
        <span className="font-semibold">{companyName}</span>. Employees marked{' '}
        <span className="font-semibold">PROBATION</span> are exempt from SSNIT contributions (5.5%
        and 13%) while retaining staff savings deductions.
      </p>

      {/* Official CAGD-Style Authorization & Signature Grid */}
      <div className="cagd-page-break-avoid grid grid-cols-2 gap-4 pt-3 lg:grid-cols-4 text-[10px]">
        <div className="border border-slate-400 p-2.5 space-y-6">
          <div className="text-[9px] font-extrabold uppercase tracking-wider text-slate-700">
            1. Prepared By (HR / Payroll)
          </div>
          <div className="border-t border-dashed border-slate-500 pt-1 space-y-0.5 text-[9.5px] text-slate-600">
            <div>Name / Sign: ________________</div>
            <div>Date: {run.runDate}</div>
          </div>
        </div>
        <div className="border border-slate-400 p-2.5 space-y-6">
          <div className="text-[9px] font-extrabold uppercase tracking-wider text-slate-700">
            2. Checked By (Accounts)
          </div>
          <div className="border-t border-dashed border-slate-500 pt-1 space-y-0.5 text-[9.5px] text-slate-600">
            <div>Name / Sign: ________________</div>
            <div>Date: ____ / ____ / 20____</div>
          </div>
        </div>
        <div className="border border-slate-400 p-2.5 space-y-6">
          <div className="text-[9px] font-extrabold uppercase tracking-wider text-slate-700">
            3. Internal Audit / Control
          </div>
          <div className="border-t border-dashed border-slate-500 pt-1 space-y-0.5 text-[9.5px] text-slate-600">
            <div>Name / Sign: ________________</div>
            <div>Date: ____ / ____ / 20____</div>
          </div>
        </div>
        <div className="border border-slate-900 bg-slate-50 p-2.5 space-y-6">
          <div className="text-[9px] font-extrabold uppercase tracking-wider text-slate-900">
            4. Approved By (CEO / MD)
          </div>
          <div className="border-t border-dashed border-slate-600 pt-1 space-y-0.5 text-[9.5px] text-slate-700">
            <div>
              {run.paidBy ? `Authorized: ${run.paidBy}` : 'Name / Sign: ________________'}
            </div>
            <div>Date: {run.paidDate || '____ / ____ / 20____'}</div>
          </div>
        </div>
      </div>

      {/* Document Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-300 pt-2 text-[9px] font-mono text-slate-500">
        <span>
          {companyName} · OFFICIAL PAYROLL VOUCHER ({voucherNo})
        </span>
        <span>
          PRINTED: {new Date().toLocaleDateString('en-GH', { year: 'numeric', month: 'short', day: 'numeric' })} · CONFIDENTIAL
        </span>
      </div>
    </div>
  );
}
