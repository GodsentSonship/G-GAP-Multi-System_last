import { jsPDF } from 'jspdf';
import type { Business } from '../types/ggap';
import type { PrintingAccountingReport } from './printingAccounting';
import { ACCOUNTING_EXPLANATIONS } from './printingAccounting';
import { addBusinessLogoToPdf, sanitizePdfText } from './receiptPdf';
import { formatMoney } from './format';

export type PrintingExportReportKind =
  | 'daily_sales'
  | 'daily_expenses'
  | 'daily_cash_closing'
  | 'weekly_summary'
  | 'monthly_pnl'
  | 'quarterly_report'
  | 'annual_report'
  | 'balance_sheet'
  | 'cash_flow'
  | 'trial_balance';

const REPORT_TITLES: Record<PrintingExportReportKind, string> = {
  daily_sales: 'Daily Sales Account Report',
  daily_expenses: 'Daily Expenses Account Report',
  daily_cash_closing: 'Daily Cash, Bank & MoMo Closing Report',
  weekly_summary: 'Weekly Financial Summary',
  monthly_pnl: 'Monthly Profit & Loss Statement',
  quarterly_report: 'Quarterly Financial Report',
  annual_report: 'Annual Financial Report',
  balance_sheet: 'Balance Sheet (Statement of Financial Position)',
  cash_flow: 'Cash Flow Statement',
  trial_balance: 'Trial Balance',
};

function escapeXml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildRowsForReport(
  report: PrintingAccountingReport,
  kind: PrintingExportReportKind
): { explanation: string; headers: string[]; rows: Array<Array<string | number>> } {
  const cur = report.currency || 'GHS';
  const fmt = (n: number) => `${cur} ${Number(n || 0).toFixed(2)}`;

  if (kind === 'daily_sales') {
    return {
      explanation: ACCOUNTING_EXPLANATIONS.revenue,
      headers: ['Date', 'Receipt #', 'Order #', 'Customer', 'Service', 'Total', 'Paid', 'Balance', 'Method', 'Status'],
      rows: report.dailySales.map((r) => [
        r.date,
        r.receiptNumber,
        r.orderNumber,
        r.customerName,
        r.serviceProvided,
        fmt(r.totalAmount),
        fmt(r.amountPaid),
        fmt(r.outstandingBalance),
        r.paymentMethod,
        r.status,
      ]),
    };
  }
  if (kind === 'daily_expenses') {
    const filtered = report.dailyExpenses.filter(
      (e) => e.date >= report.range.startDate && e.date <= report.range.endDate
    );
    return {
      explanation: ACCOUNTING_EXPLANATIONS.operatingExpenses,
      headers: ['Date', 'Category', 'Description', 'Vendor', 'Amount', 'Method', 'Responsible', 'Approval'],
      rows: filtered.map((e) => [
        e.date,
        e.category,
        e.description,
        e.vendor || '—',
        fmt(e.amount),
        e.paymentMethod || 'cash',
        e.responsiblePerson || e.recordedBy || '—',
        e.approvalStatus || 'approved',
      ]),
    };
  }
  if (kind === 'daily_cash_closing') {
    return {
      explanation: ACCOUNTING_EXPLANATIONS.cashFlow,
      headers: ['Account Name', 'Type', 'Provider', 'Opening Balance', 'Money Received', 'Money Paid', 'Closing Balance'],
      rows: report.cashBankAccounts.map((a) => [
        a.name,
        a.kind.toUpperCase(),
        a.provider,
        fmt(a.openingBalance),
        fmt(a.moneyReceived),
        fmt(a.moneyPaid),
        fmt(a.closingBalance),
      ]),
    };
  }
  if (kind === 'balance_sheet') {
    const bs = report.balanceSheet;
    return {
      explanation: ACCOUNTING_EXPLANATIONS.balanceSheet,
      headers: ['Section', 'Code', 'Account', 'Amount'],
      rows: [
        ...bs.currentAssets.map((l) => ['Current Asset', l.code, l.name, fmt(l.amount)]),
        ...bs.fixedAssets.map((l) => ['Fixed Asset', l.code, l.name, fmt(l.amount)]),
        ['Less: Depreciation', '1590', 'Accumulated Depreciation', fmt(-bs.accumulatedDepreciation)],
        ['TOTAL', '', 'TOTAL ASSETS', fmt(bs.totalAssets)],
        ...bs.currentLiabilities.map((l) => ['Current Liability', l.code, l.name, fmt(l.amount)]),
        ...bs.longTermLiabilities.map((l) => ['Long-Term Liability', l.code, l.name, fmt(l.amount)]),
        ['SUBTOTAL', '', 'TOTAL LIABILITIES', fmt(bs.totalLiabilities)],
        ...bs.equityLines.map((l) => ['Equity', l.code, l.name, fmt(l.amount)]),
        ['TOTAL', '', 'TOTAL LIABILITIES + EQUITY', fmt(bs.totalLiabilitiesAndEquity)],
      ],
    };
  }
  if (kind === 'cash_flow') {
    const cf = report.cashFlowStatement;
    return {
      explanation: ACCOUNTING_EXPLANATIONS.cashFlow,
      headers: ['Activity', 'Line Item', 'Amount'],
      rows: [
        ['Opening', 'Opening Cash, Bank & MoMo Balance', fmt(cf.openingCashBalance)],
        ['Operating', 'Cash Received from Customers', fmt(cf.operatingInflows)],
        ['Operating', 'Cash Paid for Expenses & Suppliers', fmt(-cf.operatingOutflows)],
        ['Operating', 'Net Cash from Operating Activities', fmt(cf.netOperatingCash)],
        ['Investing', 'Proceeds from Asset Disposals', fmt(cf.investingInflows)],
        ['Investing', 'Purchase of Equipment & Fixed Assets', fmt(-cf.investingOutflows)],
        ['Investing', 'Net Cash from Investing Activities', fmt(cf.netInvestingCash)],
        ['Financing', 'Capital Injections & Loans Received', fmt(cf.financingInflows)],
        ['Financing', "Owner's Drawings & Repayments", fmt(-cf.financingOutflows)],
        ['Financing', 'Net Cash from Financing Activities', fmt(cf.netFinancingCash)],
        ['Closing', 'Net Change in Cash', fmt(cf.netCashChange)],
        ['Closing', 'Closing Cash, Bank & MoMo Balance', fmt(cf.closingCashBalance)],
      ],
    };
  }
  if (kind === 'trial_balance') {
    return {
      explanation: ACCOUNTING_EXPLANATIONS.trialBalance,
      headers: ['Code', 'Account Name', 'Type', 'Debit', 'Credit'],
      rows: [
        ...report.trialBalance.rows.map((r) => [
          r.code,
          r.name,
          r.type.toUpperCase(),
          r.debit > 0 ? fmt(r.debit) : '—',
          r.credit > 0 ? fmt(r.credit) : '—',
        ]),
        ['', 'TOTALS', report.trialBalance.isBalanced ? 'BALANCED' : 'CHECK DIFF', fmt(report.trialBalance.totalDebit), fmt(report.trialBalance.totalCredit)],
      ],
    };
  }

  // P&L / Weekly / Monthly / Quarterly / Annual Financial Reports
  const is = report.incomeStatement;
  return {
    explanation: ACCOUNTING_EXPLANATIONS.incomeStatement,
    headers: ['Section', 'Code', 'Account Name', 'Amount'],
    rows: [
      ...is.revenueLines.map((l) => ['Revenue', l.code, l.name, fmt(l.amount)]),
      ['TOTAL', '', 'TOTAL REVENUE (SALES)', fmt(is.totalRevenue)],
      ...is.costOfSalesLines.map((l) => ['Cost of Sales', l.code, l.name, fmt(l.amount)]),
      ['TOTAL', '', 'TOTAL COST OF SALES', fmt(is.totalCostOfSales)],
      ['RESULT', '', 'GROSS PROFIT', fmt(is.grossProfit)],
      ...is.operatingExpenseLines.map((l) => ['Operating Expense', l.code, l.name, fmt(l.amount)]),
      ['TOTAL', '', 'TOTAL OPERATING EXPENSES', fmt(is.totalOperatingExpenses)],
      ['FINAL RESULT', '', 'NET PROFIT / (LOSS)', fmt(is.netProfit)],
    ],
  };
}

export function downloadPrintingAccountingPdf(
  report: PrintingAccountingReport,
  kind: PrintingExportReportKind,
  business?: Business | null
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 14;
  const contentW = pageW - margin * 2;
  const title = REPORT_TITLES[kind];
  const { explanation, headers, rows } = buildRowsForReport(report, kind);

  // Header band
  doc.setFillColor(15, 76, 58);
  doc.rect(0, 0, pageW, 30, 'F');
  const hasLogo = addBusinessLogoToPdf(doc, business?.logoUrl, margin, 6, 18, { withWhiteTile: true });
  const textX = hasLogo ? margin + 22 : margin;
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(sanitizePdfText(business?.tradingName || business?.name || "G'GAP Printing Press"), textX, 13);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(sanitizePdfText(title), textX, 19);
  doc.setFontSize(8);
  doc.text(
    sanitizePdfText(`Period: ${report.range.label} (${report.range.startDate} to ${report.range.endDate})  |  Generated: ${report.generatedAt.slice(0, 10)}`),
    textX,
    24.5
  );

  // Plain-English explanation strip
  let y = 37;
  doc.setFillColor(240, 249, 245);
  doc.roundedRect(margin, y, contentW, 12, 2, 2, 'F');
  doc.setTextColor(20, 70, 50);
  doc.setFontSize(8.5);
  const expLines = doc.splitTextToSize(sanitizePdfText(`Simple Guide: ${explanation}`), contentW - 6) as string[];
  doc.text(expLines.slice(0, 2), margin + 3, y + 5);
  y += 16;

  // Compact KPI summary row
  const cur = report.currency || 'GHS';
  const kpiCards = [
    ['Revenue', formatMoney(report.kpis.totalRevenue, cur)],
    ['Gross Profit', formatMoney(report.kpis.grossProfit, cur)],
    ['Net Profit', formatMoney(report.kpis.netProfit, cur)],
    ['Total Cash/Bank/MoMo', formatMoney(report.kpis.cashInHand + report.kpis.bankBalance + report.kpis.momoBalance, cur)],
  ];
  const cardW = (contentW - 6) / 4;
  kpiCards.forEach(([label, val], idx) => {
    const cx = margin + idx * (cardW + 2);
    doc.setDrawColor(215, 225, 220);
    doc.roundedRect(cx, y, cardW, 13, 1.5, 1.5, 'S');
    doc.setTextColor(95, 110, 105);
    doc.setFontSize(7);
    doc.text(sanitizePdfText(label), cx + 2.5, y + 4.5);
    doc.setTextColor(15, 35, 28);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text(sanitizePdfText(val), cx + 2.5, y + 10);
    doc.setFont('helvetica', 'normal');
  });
  y += 18;

  // Table
  const colW = contentW / headers.length;
  const drawHeader = () => {
    doc.setFillColor(232, 238, 235);
    doc.rect(margin, y, contentW, 7, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(30, 45, 40);
    headers.forEach((h, i) => {
      doc.text(sanitizePdfText(h).slice(0, 22), margin + i * colW + 1.5, y + 4.8);
    });
    doc.setFont('helvetica', 'normal');
    y += 7;
  };
  drawHeader();

  rows.forEach((row, rIdx) => {
    if (y > 276) {
      doc.addPage();
      y = 16;
      drawHeader();
    }
    const isTotal = ['TOTAL', 'RESULT', 'FINAL RESULT', 'SUBTOTAL'].includes(String(row[0] || '')) || String(row[1] || '') === 'TOTALS';
    if (isTotal) {
      doc.setFillColor(242, 248, 245);
      doc.rect(margin, y, contentW, 6.5, 'F');
      doc.setFont('helvetica', 'bold');
    } else if (rIdx % 2 === 1) {
      doc.setFillColor(250, 251, 251);
      doc.rect(margin, y, contentW, 6.2, 'F');
    }
    doc.setTextColor(25, 35, 32);
    doc.setFontSize(7.2);
    row.forEach((cell, i) => {
      doc.text(sanitizePdfText(cell).slice(0, 28), margin + i * colW + 1.5, y + 4.3);
    });
    doc.setFont('helvetica', 'normal');
    y += isTotal ? 6.5 : 6.2;
  });

  // Footer
  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p += 1) {
    doc.setPage(p);
    doc.setFontSize(7);
    doc.setTextColor(120, 130, 125);
    doc.text(
      sanitizePdfText(`G'GAP Printing Press Accounting Module — Confidential Financial Record  |  Page ${p} of ${pageCount}`),
      margin,
      290
    );
  }

  doc.save(`ggap-printing-${kind}-${report.range.startDate}.pdf`);
}

/**
 * Generates an Excel-compatible SpreadsheetML (.xls) file with business branding
 * so Microsoft Excel, LibreOffice, and Google Sheets open formatted columns directly.
 */
export function downloadPrintingAccountingExcel(
  report: PrintingAccountingReport,
  kind: PrintingExportReportKind,
  business?: Business | null
): void {
  const title = REPORT_TITLES[kind];
  const { explanation, headers, rows } = buildRowsForReport(report, kind);
  const bizName = business?.tradingName || business?.name || "G'GAP Printing Press";

  const headerRow = headers
    .map((h) => `<Cell ss:StyleID="th"><Data ss:Type="String">${escapeXml(h)}</Data></Cell>`)
    .join('');
  const dataRows = rows
    .map((r) => {
      const cells = r
        .map((c) => `<Cell><Data ss:Type="String">${escapeXml(c)}</Data></Cell>`)
        .join('');
      return `<Row>${cells}</Row>`;
    })
    .join('\n');

  const xml = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Styles>
  <Style ss:ID="title"><Font ss:Bold="1" ss:Size="14" ss:Color="#0F4C3A"/></Style>
  <Style ss:ID="sub"><Font ss:Italic="1" ss:Size="10" ss:Color="#445550"/></Style>
  <Style ss:ID="th"><Font ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#0F4C3A" ss:Pattern="Solid"/></Style>
 </Styles>
 <Worksheet ss:Name="${escapeXml(title.slice(0, 30))}">
  <Table>
   <Row><Cell ss:StyleID="title"><Data ss:Type="String">${escapeXml(bizName)} — ${escapeXml(title)}</Data></Cell></Row>
   <Row><Cell ss:StyleID="sub"><Data ss:Type="String">Period: ${escapeXml(report.range.label)} (${escapeXml(report.range.startDate)} to ${escapeXml(report.range.endDate)})</Data></Cell></Row>
   <Row><Cell ss:StyleID="sub"><Data ss:Type="String">Guide: ${escapeXml(explanation)}</Data></Cell></Row>
   <Row></Row>
   <Row>${headerRow}</Row>
   ${dataRows}
  </Table>
 </Worksheet>
</Workbook>`;

  const blob = new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `ggap-printing-${kind}-${report.range.startDate}.xls`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
