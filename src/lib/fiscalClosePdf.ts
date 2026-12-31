import { jsPDF } from 'jspdf';
import type {
  Business,
  FiscalPeriodClosePreview,
  FiscalPeriodClosingRecord,
} from '../types/ggap';
import { resolveBusinessInvoiceTheme } from './invoicePdf';
import { drawSignatureAndStampOnPdf, preparePdfImageAsset } from './pdfAssets';

type Rgb = [number, number, number];
export type FiscalCloseReportData = FiscalPeriodClosingRecord | FiscalPeriodClosePreview;

function isClosedRecord(r: FiscalCloseReportData): r is FiscalPeriodClosingRecord {
  return 'reportRef' in r;
}

function money(val: number, currency = 'GHS'): string {
  const n = Number(val || 0);
  const abs = Math.abs(n).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return n < 0 ? `-${currency} ${abs}` : `${currency} ${abs}`;
}

export async function downloadFiscalClosePdf(opts: {
  record: FiscalCloseReportData;
  business?: Business | null;
  allBusinesses?: Business[];
  notes?: string;
  generatedBy?: string;
}): Promise<void> {
  const { record, business, allBusinesses, notes, generatedBy } = opts;
  const closed = isClosedRecord(record);
  const reportRef = closed ? record.reportRef : 'PRE-CLOSE-AUDIT';
  const statusLabel = closed ? record.status.toUpperCase() : 'AUDIT PREVIEW';
  const reportNotes = closed ? record.notes : notes || '';
  const actorLabel = closed ? record.closedBy : generatedBy || 'Pre-Close Review';
  const reportDate = (closed ? record.closedAt : record.auditReport.generatedAt || new Date().toISOString()).slice(0, 10);
  const currency = business?.currency || record.auditReport.currency || 'GHS';
  const theme = resolveBusinessInvoiceTheme(business || undefined, allBusinesses);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentW = pageW - marginX * 2;
  const footerReserve = 16;

  const [logoAsset, signatureAsset, stampAsset] = await Promise.all([
    preparePdfImageAsset(business?.logoUrl, { maxDim: 480, watermarkAlpha: 0.06 }),
    preparePdfImageAsset(business?.signatureUrl, { maxDim: 480 }),
    preparePdfImageAsset(business?.stampUrl, { maxDim: 480 }),
  ]);

  const drawPageChrome = (isFirstPage: boolean) => {
    // Translucent centered watermark on every page
    if (logoAsset?.watermarkDataUrl) {
      let wmW = 92;
      let wmH = wmW / logoAsset.aspect;
      if (wmH > 92) {
        wmH = 92;
        wmW = wmH * logoAsset.aspect;
      }
      try {
        doc.addImage(
          logoAsset.watermarkDataUrl,
          'PNG',
          (pageW - wmW) / 2,
          (pageH - wmH) / 2,
          wmW,
          wmH,
          undefined,
          'FAST'
        );
      } catch {
        // skip safely
      }
    }

    // Left/Right half-theme accent bars
    doc.setFillColor(...theme.rgb);
    doc.rect(0, 0, pageW * 0.62, 4, 'F');
    doc.setFillColor(...theme.dark);
    doc.rect(pageW * 0.62, 0, pageW * 0.38, 4, 'F');

    if (isFirstPage) {
      // Bold business header
      let logoEndX = marginX;
      if (logoAsset?.dataUrl) {
        let lw = 24;
        let lh = lw / logoAsset.aspect;
        if (lh > 20) {
          lh = 20;
          lw = lh * logoAsset.aspect;
        }
        try {
          doc.addImage(logoAsset.dataUrl, 'PNG', marginX, 10, lw, lh, undefined, 'FAST');
          logoEndX = marginX + lw + 4;
        } catch {
          // skip safely
        }
      }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(16);
      doc.setTextColor(...theme.dark);
      doc.text((business?.name || record.businessName || "G'GAP Group").toUpperCase(), logoEndX, 16);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(...theme.mutedGray);
      const contactLine = [business?.address, business?.phone, business?.email]
        .filter(Boolean)
        .join('  ·  ');
      if (contactLine) doc.text(doc.splitTextToSize(contactLine, 105)[0], logoEndX, 21);
      if (business?.taxId) {
        doc.text(`TIN: ${business.taxId}`, logoEndX, 25.5);
      }

      // Report badge top-right
      doc.setFillColor(...theme.rgb);
      doc.roundedRect(pageW - marginX - 58, 10, 58, 18, 2, 2, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(255, 255, 255);
      doc.text(
        record.periodType === 'annual' ? 'ANNUAL YEAR-END CLOSE' : 'PERIOD CLOSE REPORT',
        pageW - marginX - 29,
        16,
        { align: 'center' }
      );
      doc.setFontSize(10);
      doc.text(reportRef, pageW - marginX - 29, 22, { align: 'center' });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.text(statusLabel, pageW - marginX - 29, 26, { align: 'center' });

      // Divider
      doc.setDrawColor(...theme.rgb);
      doc.setLineWidth(0.5);
      doc.line(marginX, 32, pageW - marginX, 32);
    } else {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(...theme.rgb);
      doc.text(
        `${(business?.name || record.businessName).toUpperCase()} — ${record.periodLabel} (${reportRef})`,
        marginX,
        12
      );
      doc.setDrawColor(220, 225, 230);
      doc.setLineWidth(0.3);
      doc.line(marginX, 14.5, pageW - marginX, 14.5);
    }
  };

  drawPageChrome(true);
  let y = 37;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageH - footerReserve) {
      doc.addPage();
      drawPageChrome(false);
      y = 20;
    }
  };

  const sectionHeading = (title: string, subtitle?: string) => {
    ensureSpace(14);
    doc.setFillColor(...theme.softTint);
    doc.rect(marginX, y, contentW, 7.5, 'F');
    doc.setFillColor(...theme.rgb);
    doc.rect(marginX, y, 2.2, 7.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...theme.dark);
    doc.text(title.toUpperCase(), marginX + 4.5, y + 5.1);
    if (subtitle) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(...theme.mutedGray);
      doc.text(subtitle, pageW - marginX - 2, y + 5.1, { align: 'right' });
    }
    y += 10.5;
  };

  const drawSimpleTable = (
    headers: string[],
    colWidths: number[],
    aligns: Array<'left' | 'right' | 'center'>,
    rows: string[][],
    optsTable?: { boldLastRow?: boolean; emptyText?: string; rowColors?: Array<Rgb | undefined> }
  ) => {
    ensureSpace(14);
    // Header row
    doc.setFillColor(...theme.dark);
    doc.rect(marginX, y, contentW, 6.8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(255, 255, 255);
    let cx = marginX;
    headers.forEach((h, i) => {
      const tx =
        aligns[i] === 'right' ? cx + colWidths[i] - 2 : aligns[i] === 'center' ? cx + colWidths[i] / 2 : cx + 2;
      doc.text(h, tx, y + 4.6, { align: aligns[i] });
      cx += colWidths[i];
    });
    y += 6.8;

    if (rows.length === 0) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(7.5);
      doc.setTextColor(...theme.mutedGray);
      doc.text(optsTable?.emptyText || 'No records for this section.', marginX + 2, y + 5);
      y += 8;
      return;
    }

    rows.forEach((r, rIdx) => {
      const wrapped = r.map((cell, cIdx) => doc.splitTextToSize(String(cell ?? ''), Math.max(10, colWidths[cIdx] - 3.5)));
      const maxLines = Math.max(1, ...wrapped.map((w) => w.length));
      const rowH = Math.max(5.8, maxLines * 3.6 + 2.2);
      if (y + rowH > pageH - footerReserve) {
        doc.addPage();
        drawPageChrome(false);
        y = 20;
        // Repeat table header
        doc.setFillColor(...theme.dark);
        doc.rect(marginX, y, contentW, 6.5, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.2);
        doc.setTextColor(255, 255, 255);
        let hx = marginX;
        headers.forEach((h, i) => {
          const tx =
            aligns[i] === 'right' ? hx + colWidths[i] - 2 : aligns[i] === 'center' ? hx + colWidths[i] / 2 : hx + 2;
          doc.text(h, tx, y + 4.4, { align: aligns[i] });
          hx += colWidths[i];
        });
        y += 6.5;
      }

      const isLastBold = Boolean(optsTable?.boldLastRow && rIdx === rows.length - 1);
      if (isLastBold) {
        doc.setFillColor(...theme.softTintStrong);
        doc.rect(marginX, y, contentW, rowH, 'F');
      } else if (rIdx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(marginX, y, contentW, rowH, 'F');
      }
      doc.setDrawColor(232, 236, 241);
      doc.setLineWidth(0.15);
      doc.line(marginX, y + rowH, marginX + contentW, y + rowH);

      doc.setFont('helvetica', isLastBold ? 'bold' : 'normal');
      doc.setFontSize(7.1);
      const customColor = optsTable?.rowColors?.[rIdx];
      doc.setTextColor(...(customColor || theme.dark));

      let rx = marginX;
      wrapped.forEach((lines, cIdx) => {
        const tx =
          aligns[cIdx] === 'right' ? rx + colWidths[cIdx] - 2 : aligns[cIdx] === 'center' ? rx + colWidths[cIdx] / 2 : rx + 2;
        doc.text(lines, tx, y + 4, { align: aligns[cIdx] });
        rx += colWidths[cIdx];
      });
      y += rowH;
    });
    y += 4;
  };

  // --- Metadata strip ---
  doc.setFillColor(...theme.softTint);
  doc.roundedRect(marginX, y, contentW, 20, 1.5, 1.5, 'F');
  doc.setFontSize(7.5);
  const metaItems: Array<[string, string, number, number]> = [
    [closed ? 'CLOSED PERIOD' : 'AUDITED PERIOD', `${record.periodLabel} (${record.startDate} to ${record.endDate})`, marginX + 4, y + 6],
    [closed ? 'NEW PERIOD STARTED' : 'NEXT PERIOD', `${record.nextPeriodLabel} (effective ${record.nextPeriodStartDate})`, marginX + contentW / 2 + 2, y + 6],
    [closed ? 'CLOSED BY / DATE' : 'PREPARED BY / DATE', `${actorLabel} · ${reportDate}`, marginX + 4, y + 13.5],
    ['SYSTEM AUDIT SCORE', `${record.auditReport.healthScore} / 100 (${record.auditReport.summary.critical} critical · ${record.auditReport.summary.warning} warnings)`, marginX + contentW / 2 + 2, y + 13.5],
  ];
  metaItems.forEach(([lbl, val, x, my]) => {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...theme.rgb);
    doc.text(lbl, x, my);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...theme.dark);
    doc.text(doc.splitTextToSize(val, contentW / 2 - 8)[0], x, my + 3.8);
  });
  y += 25;

  if (closed && record.status === 'reopened') {
    doc.setFillColor(254, 242, 242);
    doc.setDrawColor(220, 38, 38);
    doc.roundedRect(marginX, y, contentW, 11, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(185, 28, 28);
    doc.text(`PERIOD REOPENED by ${record.reopenedBy || 'Admin'} on ${(record.reopenedAt || '').slice(0, 10)}`, marginX + 4, y + 4.8);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.text(`Reason: ${record.reopenReason || '—'}`, marginX + 4, y + 8.6);
    y += 15;
  }

  if (record.auditReport.executiveSummary) {
    ensureSpace(16);
    const crit = record.auditReport.summary.critical;
    const warn = record.auditReport.summary.warning;
    if (crit > 0) {
      doc.setFillColor(254, 242, 242);
      doc.setDrawColor(220, 38, 38);
    } else if (warn > 0) {
      doc.setFillColor(255, 251, 235);
      doc.setDrawColor(217, 119, 6);
    } else {
      doc.setFillColor(236, 253, 245);
      doc.setDrawColor(5, 150, 105);
    }
    const execLines = doc.splitTextToSize(record.auditReport.executiveSummary, contentW - 8);
    const boxH = 8 + execLines.length * 3.8;
    doc.roundedRect(marginX, y, contentW, boxH, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(...(crit > 0 ? ([185, 28, 28] as Rgb) : warn > 0 ? ([146, 64, 14] as Rgb) : ([21, 128, 61] as Rgb)));
    doc.text(
      crit > 0
        ? 'AUDIT VERDICT: FIX CRITICAL ISSUES FIRST'
        : warn > 0
          ? 'AUDIT VERDICT: REVIEW WARNINGS BEFORE CLOSING'
          : 'AUDIT VERDICT: READY TO CLOSE',
      marginX + 4,
      y + 4.8
    );
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(...theme.dark);
    doc.text(execLines, marginX + 4, y + 8.8);
    y += boxH + 4;
  }

  // --- Executive KPI Cards ---
  const fs = record.financialSummary;
  const kpiGap = 3;
  const kpiW = (contentW - kpiGap * 3) / 4;
  const kpis = [
    { label: 'TOTAL REVENUE', val: money(fs.totalRevenue, currency), sub: `${fs.invoiceCount} invoices` },
    { label: 'NET PROFIT / (LOSS)', val: money(fs.netProfit, currency), sub: `${fs.profitMarginPct}% margin` },
    { label: 'CLOSING LIQUIDITY', val: money(fs.closingCashBankMomo, currency), sub: 'Cash + MoMo + Bank' },
    { label: 'RETAINED EARNINGS B/F', val: money(fs.retainedEarningsAfter, currency), sub: `Prev: ${money(fs.retainedEarningsBefore, currency)}` },
  ];
  kpis.forEach((k, idx) => {
    const kx = marginX + idx * (kpiW + kpiGap);
    doc.setDrawColor(...theme.rgb);
    doc.setLineWidth(0.35);
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(kx, y, kpiW, 18, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.setTextColor(...theme.mutedGray);
    doc.text(k.label, kx + 3, y + 5.2);
    doc.setFontSize(9.5);
    doc.setTextColor(...theme.dark);
    doc.text(k.val, kx + 3, y + 11.2);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.2);
    doc.setTextColor(...theme.rgb);
    doc.text(k.sub, kx + 3, y + 15.5);
  });
  y += 23;

  // --- 1. Profit & Loss Summary ---
  sectionHeading('1. Income Statement (Profit & Loss Summary)', `${record.startDate} to ${record.endDate}`);
  drawSimpleTable(
    ['Line Item', 'Volume / Note', 'Amount'],
    [contentW * 0.5, contentW * 0.25, contentW * 0.25],
    ['left', 'left', 'right'],
    [
      ['Gross Sales Revenue', `${fs.invoiceCount} finalized invoice(s)`, money(fs.totalRevenue, currency)],
      ['Cash / MoMo / Bank Collections', `${fs.paymentCount} receipt(s)`, money(fs.totalCollections, currency)],
      ['Cost of Materials & Purchases', 'Direct costs', money(-fs.totalPurchases, currency)],
      ['Gross Profit', 'Revenue less direct costs', money(fs.grossProfit, currency)],
      ['Total Operating Expenses (incl. purchases)', `${fs.expenseCount} expense(s)`, money(-fs.totalExpenses, currency)],
      ['Payroll Gross Salaries & Wages', `${fs.payrollRunCount} payroll run(s)`, money(-fs.totalPayrollGross, currency)],
      ['Bad Debt Written Off', 'Uncollectible invoices', money(-fs.totalBadDebt, currency)],
      ['Net Profit / (Loss) Transferred to Retained Earnings', `${fs.profitMarginPct}% net margin`, money(fs.netProfit, currency)],
    ],
    { boldLastRow: true }
  );

  // --- 2. Balance Sheet Position & Carry-Forward ---
  sectionHeading('2. Statement of Financial Position (Carried Forward)', `Opening of ${record.nextPeriodLabel}`);
  drawSimpleTable(
    ['Balance Sheet Category', 'Classification', 'Closing / B/F Balance'],
    [contentW * 0.5, contentW * 0.25, contentW * 0.25],
    ['left', 'left', 'right'],
    [
      ['Cash, Mobile Money & Bank Accounts', 'Current Asset', money(fs.closingCashBankMomo, currency)],
      ['Accounts Receivable (Customer Debtors)', 'Current Asset', money(fs.totalReceivables, currency)],
      ['Inventory & Stock on Hand', 'Current Asset', money(fs.totalInventoryValue, currency)],
      ['Staff Loans Receivable', 'Current Asset', money(fs.totalStaffLoans, currency)],
      ['Fixed Assets (Net Book Value)', 'Non-Current Asset', money(fs.totalFixedAssetsNet, currency)],
      ['TOTAL ASSETS CARRIED FORWARD', 'Asset Total', money(fs.totalAssets, currency)],
      ['Supplier Unreceived / Payables', 'Current Liability', money(fs.totalPayables, currency)],
      ['PAYE & SSNIT Tax Obligations', 'Statutory Liability', money(fs.totalTaxOutstanding, currency)],
      ['Staff Savings Balances', 'Liability', money(fs.totalStaffSavings, currency)],
      ['Business Loans Outstanding', 'Liability', money(fs.totalLoansOutstanding, currency)],
      ['TOTAL LIABILITIES CARRIED FORWARD', 'Liability Total', money(fs.totalLiabilities, currency)],
      ['Retained Earnings (After Close)', 'Equity', money(fs.retainedEarningsAfter, currency)],
      ['NET EQUITY CARRIED FORWARD (Assets - Liabilities)', 'Total Equity', money(fs.totalEquity, currency)],
    ],
    { boldLastRow: true }
  );

  // --- 3. Chart of Accounts Closing & Brought-Forward Schedule ---
  sectionHeading('3. General Ledger Closing & Opening Balances B/F', `${record.ledgerSnapshots.length} accounts`);
  drawSimpleTable(
    ['Code', 'Account Name', 'Type', 'Closing Bal.', 'Opening B/F', 'Action'],
    [14, 58, 18, 28, 28, contentW - 146],
    ['left', 'left', 'left', 'right', 'right', 'center'],
    record.ledgerSnapshots.map((a) => [
      a.code,
      a.name,
      a.type.toUpperCase(),
      money(a.closingBalance, currency),
      money(a.broughtForwardBalance, currency),
      a.action === 'closed_to_retained_earnings' ? 'Closed to 3100' : 'Carried Fwd',
    ]),
    { emptyText: 'No ledger accounts configured for this business.' }
  );

  // --- 4. Sub-Ledger Schedules ---
  sectionHeading('4. Money Accounts (Cash, MoMo & Bank) B/F', `${record.moneyAccountSnapshots.length} account(s)`);
  drawSimpleTable(
    ['Account Name', 'Type', 'Provider', 'Account No.', 'Balance B/F'],
    [52, 20, 36, 40, contentW - 148],
    ['left', 'left', 'left', 'left', 'right'],
    record.moneyAccountSnapshots.map((m) => [
      m.name,
      m.kind.toUpperCase(),
      m.provider || '—',
      m.accountNumber || '—',
      money(m.broughtForwardBalance, currency),
    ]),
    { emptyText: 'No money accounts recorded.' }
  );

  sectionHeading('5. Customer Debtors Carried Forward', `${record.debtorSnapshots.length} account(s)`);
  drawSimpleTable(
    ['Customer Name', 'Phone', 'Unpaid Invoices', 'Balance B/F'],
    [contentW * 0.45, contentW * 0.22, contentW * 0.13, contentW * 0.2],
    ['left', 'left', 'center', 'right'],
    record.debtorSnapshots.map((d) => [
      d.customerName,
      d.phone || '—',
      String(d.unpaidInvoices),
      money(d.balance, currency),
    ]),
    { emptyText: 'Zero unpaid customer receivables carried forward.' }
  );

  sectionHeading('6. Inventory, Fixed Assets, Loans & Statutory Taxes');
  drawSimpleTable(
    ['Item / SKU', 'Qty on Hand', 'Unit Cost', 'Total Value'],
    [contentW * 0.48, contentW * 0.18, contentW * 0.16, contentW * 0.18],
    ['left', 'right', 'right', 'right'],
    record.inventorySnapshots.map((s) => [
      `${s.name} (${s.sku})`,
      `${s.quantityOnHand} ${s.unit}`,
      money(s.unitCost, currency),
      money(s.totalValue, currency),
    ]),
    { emptyText: 'No stock items recorded.' }
  );

  if (record.fixedAssetSnapshots.length > 0) {
    drawSimpleTable(
      ['Asset Tag / Name', 'Category', 'Cost', 'Accum. Dep.', 'Net Book Value'],
      [62, 30, 30, 30, contentW - 152],
      ['left', 'left', 'right', 'right', 'right'],
      record.fixedAssetSnapshots.map((a) => [
        `${a.assetTag} — ${a.name}`,
        a.category,
        money(a.purchaseCost, currency),
        money(a.accumulatedDepreciation, currency),
        money(a.netBookValue, currency),
      ])
    );
  }

  drawSimpleTable(
    ['Obligation / Facility', 'Status / Note', 'Total / Principal', 'Settled / Paid', 'Outstanding B/F'],
    [54, 28, 34, 32, contentW - 148],
    ['left', 'left', 'right', 'right', 'right'],
    [
      ['GRA PAYE Tax', record.taxSnapshots.payeOutstanding > 0 ? 'Balance Due' : 'Settled', money(record.taxSnapshots.payeLiability, currency), money(record.taxSnapshots.payePaid, currency), money(record.taxSnapshots.payeOutstanding, currency)],
      ['SSNIT Pensions (18.5%)', record.taxSnapshots.ssnitOutstanding > 0 ? 'Balance Due' : 'Settled', money(record.taxSnapshots.ssnitLiability, currency), money(record.taxSnapshots.ssnitPaid, currency), money(record.taxSnapshots.ssnitOutstanding, currency)],
      ...record.loanSnapshots.map((l) => [
        `Loan: ${l.lender}`,
        l.loanType.replace(/_/g, ' '),
        money(l.principal, currency),
        money(Math.max(0, l.principal - l.balanceRemaining), currency),
        money(l.balanceRemaining, currency),
      ]),
    ]
  );

  // --- 7. Full System Audit Report ---
  sectionHeading(
    `7. Full System Audit Report (Health Score: ${record.auditReport.healthScore}/100)`,
    `${record.auditReport.summary.critical} critical · ${record.auditReport.summary.warning} warnings · ${record.auditReport.summary.info} tips · ${record.auditReport.summary.pass} passed`
  );
  drawSimpleTable(
    ['Severity', 'Category', 'What We Found & Why It Matters', 'How To Correct It'],
    [17, 25, 76, contentW - 118],
    ['center', 'left', 'left', 'left'],
    record.auditReport.findings.map((f) => {
      const detailParts = [
        `${f.title}${f.metric ? ` (${f.metric})` : ''}`,
        f.detail,
        f.whyItMatters ? `Why it matters: ${f.whyItMatters}` : '',
        f.affectedRecords?.length ? `Affected: ${f.affectedRecords.join(', ')}` : '',
      ].filter(Boolean);
      const fixText = f.steps?.length
        ? f.steps.map((s, idx) => `${idx + 1}. ${s}`).join('\n')
        : f.solution;
      return [
        f.severity.toUpperCase(),
        f.category,
        detailParts.join('\n'),
        fixText,
      ];
    }),
    {
      rowColors: record.auditReport.findings.map((f): Rgb | undefined =>
        f.severity === 'critical'
          ? [185, 28, 28]
          : f.severity === 'warning'
            ? [146, 64, 14]
            : f.severity === 'pass'
              ? [21, 128, 61]
              : undefined
      ),
    }
  );

  // Management Notes
  if (reportNotes) {
    ensureSpace(18);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...theme.rgb);
    doc.text('MANAGEMENT CLOSING NOTES', marginX, y + 3);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(...theme.dark);
    const noteLines = doc.splitTextToSize(reportNotes, contentW);
    doc.text(noteLines, marginX, y + 7.5);
    y += 7.5 + noteLines.length * 4 + 4;
  }

  // Closing & Opening Journal Reference Summary
  ensureSpace(16);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.3);
  doc.setTextColor(...theme.mutedGray);
  doc.text(
    closed
      ? `Journal Summary: ${record.autoPostedJournalsCount} operational entries auto-posted  ·  ${record.closingJournalEntryIds.length} closing journal voucher(s) posted  ·  ${record.openingJournalEntryIds.length} opening balance b/f voucher(s) created for ${record.nextPeriodLabel}.`
      : `Unposted Operational Records Pending Review: ${record.unpostedCounts.total} total (${record.unpostedCounts.invoices} invoices, ${record.unpostedCounts.payments} receipts, ${record.unpostedCounts.expenses} expenses, ${record.unpostedCounts.payrollRuns} payroll runs).`,
    marginX,
    y + 3
  );
  y += 12;

  // Authorization Signature & Company Stamp
  ensureSpace(34);
  const sigCenterX = pageW - marginX - 32;
  const sigLineY = y + 20;
  drawSignatureAndStampOnPdf(doc, {
    signature: signatureAsset,
    stamp: stampAsset,
    lineCenterX: sigCenterX,
    lineY: sigLineY,
    lineWidth: 52,
  });
  doc.setDrawColor(...theme.dark);
  doc.setLineWidth(0.35);
  doc.line(sigCenterX - 26, sigLineY, sigCenterX + 26, sigLineY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...theme.dark);
  doc.text(business?.signatoryName || actorLabel || 'Authorized Signatory', sigCenterX, sigLineY + 4.5, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(...theme.mutedGray);
  doc.text(business?.signatoryTitle || 'CEO / Administrator', sigCenterX, sigLineY + 8.5, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...theme.dark);
  doc.text(closed ? 'CERTIFICATION' : 'PRE-CLOSE AUDIT DECLARATION', marginX, sigLineY - 8);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(...theme.mutedGray);
  doc.text(
    doc.splitTextToSize(
      closed
        ? `This certifies that ${record.periodLabel} (${record.startDate} to ${record.endDate}) has been audited and closed, with all permanent account balances brought forward into ${record.nextPeriodLabel}.`
        : `Pre-close audit preview for ${record.periodLabel} (${record.startDate} to ${record.endDate}). Review and resolve any critical or warning findings above before officially closing the period and starting ${record.nextPeriodLabel}.`,
      contentW - 72
    ),
    marginX,
    sigLineY - 3.5
  );

  // Page numbering footer on every page
  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    doc.setDrawColor(220, 225, 230);
    doc.setLineWidth(0.25);
    doc.line(marginX, pageH - 11, pageW - marginX, pageH - 11);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...theme.footerGray);
    doc.text(
      `${business?.name || record.businessName} · Official Year-End Close & Audit Pack · Ref: ${reportRef}`,
      marginX,
      pageH - 6.5
    );
    doc.text(`Page ${p} of ${pageCount}`, pageW - marginX, pageH - 6.5, { align: 'right' });
  }

  const safeSlug = `${reportRef}_${record.periodLabel}`.replace(/[^a-zA-Z0-9_-]+/g, '_');
  doc.save(`${safeSlug}.pdf`);
}
