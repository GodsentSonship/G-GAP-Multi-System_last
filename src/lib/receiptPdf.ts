import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import type { Business, Invoice, Payment } from '../types/ggap';
import { formatDate, formatMoney } from './format';

export async function downloadOfficialReceiptPdf(opts: {
  payment: Payment;
  invoice?: Invoice;
  business?: Business;
  origin?: string;
}): Promise<void> {
  const { payment, invoice, business } = opts;
  const origin =
    opts.origin ||
    business?.paymentSettings?.paymentLinkBaseUrl?.replace(/\/+$/, '') ||
    (typeof window !== 'undefined' ? window.location.origin : 'https://g-gap-buz.app');
  const currency = business?.currency || 'GHS';
  const reviewToken = invoice?.reviewToken || `rev-${payment.invoiceNumber.toLowerCase()}`;
  const receiptUrl = `${origin}/receipt/${payment.id}`;
  const reviewUrl = `${origin}/review/${reviewToken}`;

  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();

  // Header band
  doc.setFillColor(124, 24, 92);
  doc.rect(0, 0, pageW, 34, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text(business?.name || "G'GAP Multi-System", 16, 15);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  const subLine = [business?.address, business?.phone, business?.email].filter(Boolean).join('  •  ');
  if (subLine) doc.text(subLine, 16, 22);
  if (business?.ghanaPostGps) doc.text(`Ghana Post GPS: ${business.ghanaPostGps}`, 16, 28);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('OFFICIAL PAYMENT RECEIPT', pageW - 16, 15, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(`Receipt #: ${payment.receiptNumber}`, pageW - 16, 22, { align: 'right' });
  doc.text(`Date: ${formatDate(payment.paymentDate)}`, pageW - 16, 28, { align: 'right' });

  // Confirmation strip
  const remaining = invoice ? Math.max(0, invoice.total - invoice.paidAmount) : 0;
  const isPaidFull = invoice ? remaining <= 0 : true;
  doc.setFillColor(236, 253, 245);
  doc.roundedRect(16, 42, pageW - 32, 13, 2, 2, 'F');
  doc.setTextColor(6, 95, 70);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(
    isPaidFull
      ? 'STATUS: PAYMENT CONFIRMED — INVOICE SETTLED IN FULL'
      : `STATUS: PAYMENT CONFIRMED — BALANCE DUE: ${formatMoney(remaining, currency)}`,
    21,
    50
  );

  // Customer & settlement metadata
  doc.setTextColor(24, 24, 27);
  doc.setFontSize(10);
  let y = 66;
  const leftMeta: [string, string][] = [
    ['Received From', payment.customerName],
    ['Invoice Number', payment.invoiceNumber],
    ['Payment Method', payment.method.replace('_', ' ').toUpperCase()],
  ];
  const rightMeta: [string, string][] = [
    ['Reference / ID', payment.reference || '—'],
    ['Receipt Number', payment.receiptNumber],
    ['Payment Date', formatDate(payment.paymentDate)],
  ];

  leftMeta.forEach(([k, v], idx) => {
    const rowY = y + idx * 11;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.setFontSize(8.5);
    doc.text(k.toUpperCase(), 16, rowY);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(24, 24, 27);
    doc.setFontSize(10.5);
    doc.text(v, 16, rowY + 4.5);
  });

  rightMeta.forEach(([k, v], idx) => {
    const rowY = y + idx * 11;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.setFontSize(8.5);
    doc.text(k.toUpperCase(), pageW / 2 + 6, rowY);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(24, 24, 27);
    doc.setFontSize(10.5);
    doc.text(v, pageW / 2 + 6, rowY + 4.5);
  });

  y = 104;

  // Invoice line items table (if invoice present)
  if (invoice && invoice.lines.length > 0) {
    doc.setFillColor(248, 250, 252);
    doc.rect(16, y, pageW - 32, 8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text('DESCRIPTION', 19, y + 5.5);
    doc.text('QTY', 128, y + 5.5, { align: 'right' });
    doc.text('UNIT', 156, y + 5.5, { align: 'right' });
    doc.text('TOTAL', pageW - 19, y + 5.5, { align: 'right' });
    y += 12;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(24, 24, 27);
    for (const line of invoice.lines.slice(0, 12)) {
      if (y > 215) break;
      const desc = line.description.length > 52 ? `${line.description.slice(0, 50)}…` : line.description;
      doc.text(desc, 19, y);
      doc.text(String(line.quantity), 128, y, { align: 'right' });
      doc.text(formatMoney(line.unitPrice, currency), 156, y, { align: 'right' });
      doc.text(formatMoney(line.total, currency), pageW - 19, y, { align: 'right' });
      doc.setDrawColor(226, 232, 240);
      doc.line(16, y + 2.5, pageW - 16, y + 2.5);
      y += 8;
    }
    y += 4;
  }

  // Highlighted amount paid card
  doc.setFillColor(250, 245, 255);
  doc.setDrawColor(124, 24, 92);
  doc.roundedRect(16, y, pageW - 32, 22, 2.5, 2.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(71, 85, 105);
  doc.text('AMOUNT PAID NOW', 22, y + 9);
  doc.setFontSize(16);
  doc.setTextColor(124, 24, 92);
  doc.text(formatMoney(payment.amount, currency), pageW - 22, y + 10.5, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  if (invoice) {
    doc.text(
      `Invoice Total: ${formatMoney(invoice.total, currency)}   •   Total Paid to Date: ${formatMoney(invoice.paidAmount, currency)}   •   Balance Due: ${formatMoney(remaining, currency)}`,
      22,
      y + 17.5
    );
  }
  y += 30;

  if (payment.notes) {
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`Notes: ${payment.notes}`, 16, y);
    y += 8;
  }

  // QR codes for receipt verification & customer service rating
  try {
    const [receiptQr, reviewQr] = await Promise.all([
      QRCode.toDataURL(receiptUrl, { width: 200, margin: 1 }),
      QRCode.toDataURL(reviewUrl, { width: 200, margin: 1 }),
    ]);

    const boxY = Math.max(y + 4, 224);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(16, boxY, (pageW - 38) / 2, 42, 2, 2, 'D');
    doc.addImage(receiptQr, 'PNG', 20, boxY + 5, 26, 26);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(24, 24, 27);
    doc.text('Verify / Download Receipt', 50, boxY + 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Scan or open:', 50, boxY + 18);
    doc.textWithLink(receiptUrl.slice(0, 44), 50, boxY + 23, { url: receiptUrl });

    const rightBoxX = 16 + (pageW - 38) / 2 + 6;
    doc.roundedRect(rightBoxX, boxY, (pageW - 38) / 2, 42, 2, 2, 'D');
    doc.addImage(reviewQr, 'PNG', rightBoxX + 4, boxY + 5, 26, 26);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(124, 24, 92);
    doc.text('Rate Our Service ★', rightBoxX + 34, boxY + 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Share feedback for management:', rightBoxX + 34, boxY + 18);
    doc.textWithLink(reviewUrl.slice(0, 44), rightBoxX + 34, boxY + 23, { url: reviewUrl });
  } catch {
    // Fallback if QR rendering unavailable
  }

  doc.setFontSize(8);
  doc.setTextColor(148, 163, 184);
  doc.text(
    `Thank you for your business with ${business?.name || "G'GAP"}. Computer-generated official receipt.`,
    pageW / 2,
    284,
    { align: 'center' }
  );

  doc.save(`GGAP-Receipt-${payment.receiptNumber}.pdf`);
}

export async function downloadCounterQrPosterPdf(opts: {
  business: Business;
  qrUrl: string;
}): Promise<void> {
  const { business, qrUrl } = opts;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();

  doc.setFillColor(124, 24, 92);
  doc.rect(0, 0, pageW, 44, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.text(business.name, pageW / 2, 20, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.text('SCAN QR CODE TO PAY YOUR INVOICE ONLINE', pageW / 2, 31, { align: 'center' });

  const qrData = await QRCode.toDataURL(qrUrl, { width: 520, margin: 2 });
  const qrSize = 110;
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect((pageW - qrSize - 16) / 2, 58, qrSize + 16, qrSize + 16, 4, 4, 'D');
  doc.addImage(qrData, 'PNG', (pageW - qrSize) / 2, 66, qrSize, qrSize);

  doc.setTextColor(24, 24, 27);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('Instant Mobile Money & Card Checkout', pageW / 2, 196, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    '1. Point your phone camera at the QR code above   •   2. Select your invoice & approve payment',
    pageW / 2,
    206,
    { align: 'center' }
  );
  doc.text(
    '3. Receive your instant receipt download link & service rating link',
    pageW / 2,
    214,
    { align: 'center' }
  );

  if (business.paymentSettings?.momoMerchantNumber) {
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(30, 226, pageW - 60, 20, 3, 3, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(124, 24, 92);
    doc.text(
      `${business.paymentSettings.momoMerchantNetwork || 'MTN MoMo'}: ${business.paymentSettings.momoMerchantNumber}`,
      pageW / 2,
      238,
      { align: 'center' }
    );
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.textWithLink(qrUrl, pageW / 2, 260, { url: qrUrl, align: 'center' });

  doc.save(`${business.name.replace(/[^a-z0-9]+/gi, '-')}-QR-Pay-Poster.pdf`);
}

export interface ReportPdfRow {
  cells: string[];
  isSection?: boolean;
  isTotal?: boolean;
  highlight?: 'positive' | 'negative';
}

export function downloadFinancialReportPdf(opts: {
  business?: Business;
  reportTitle: string;
  periodLabel: string;
  headers: string[];
  rows: ReportPdfRow[];
  filenameSlug: string;
}): void {
  const { business, reportTitle, periodLabel, headers, rows, filenameSlug } = opts;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 15;
  const usableW = pageW - margin * 2;

  const drawHeader = () => {
    doc.setFillColor(124, 24, 92);
    doc.rect(0, 0, pageW, 28, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.text(business?.name || "G'GAP Multi-System", margin, 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    const meta = [
      business?.address,
      business?.registrationNumber || business?.taxId,
      business?.phone,
      business?.email,
    ]
      .filter(Boolean)
      .join('  •  ');
    if (meta) doc.text(meta.slice(0, 95), margin, 19);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text(reportTitle, pageW - margin, 12, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(periodLabel, pageW - margin, 19, { align: 'right' });
  };

  drawHeader();

  const colCount = Math.max(1, headers.length);
  const firstColW = colCount === 2 ? usableW * 0.68 : usableW * (colCount <= 4 ? 0.36 : 0.22);
  const otherColW = colCount > 1 ? (usableW - firstColW) / (colCount - 1) : 0;

  const colX = (idx: number) => (idx === 0 ? margin : margin + firstColW + (idx - 1) * otherColW);
  const colRightX = (idx: number) => (idx === 0 ? margin + firstColW : margin + firstColW + idx * otherColW);

  let y = 37;
  const drawTableHeader = () => {
    doc.setFillColor(244, 244, 246);
    doc.rect(margin, y - 5, usableW, 7.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    headers.forEach((h, i) => {
      if (i === 0) doc.text(h, colX(i) + 1.5, y);
      else doc.text(h, colRightX(i) - 1.5, y, { align: 'right' });
    });
    y += 7;
  };

  drawTableHeader();

  for (const row of rows) {
    if (y > pageH - 18) {
      doc.addPage();
      drawHeader();
      y = 37;
      drawTableHeader();
    }

    if (row.isSection) {
      doc.setFillColor(248, 245, 248);
      doc.rect(margin, y - 4.5, usableW, 7, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(124, 24, 92);
      doc.text(String(row.cells[0] || '').toUpperCase(), margin + 1.5, y);
      y += 6.5;
      continue;
    }

    if (row.isTotal) {
      doc.setDrawColor(180, 180, 190);
      doc.line(margin, y - 4.2, pageW - margin, y - 4.2);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
    } else {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
    }

    if (row.highlight === 'negative') doc.setTextColor(185, 28, 28);
    else if (row.highlight === 'positive') doc.setTextColor(124, 24, 92);
    else doc.setTextColor(24, 24, 27);

    row.cells.forEach((val, idx) => {
      const txt = String(val ?? '');
      if (idx === 0) {
        const clipped = txt.length > 60 ? `${txt.slice(0, 58)}…` : txt;
        doc.text(clipped, colX(idx) + 1.5, y);
      } else {
        const clipped = txt.length > 26 ? `${txt.slice(0, 24)}…` : txt;
        doc.text(clipped, colRightX(idx) - 1.5, y, { align: 'right' });
      }
    });

    doc.setDrawColor(235, 235, 240);
    doc.line(margin, y + 2, pageW - margin, y + 2);
    y += 6.5;
  }

  doc.save(`${(business?.name || 'GGAP').replace(/[^a-z0-9]+/gi, '-')}-${filenameSlug}.pdf`);
}

