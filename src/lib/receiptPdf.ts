import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import type { Business, Invoice, Payment } from '../types/ggap';
import { formatDate, formatMoney } from './format';
import { drawSignatureAndStampOnPdf, preparePdfImageAsset } from './pdfAssets';

/**
 * Normalizes Unicode glyphs unsupported by jsPDF's built-in WinAnsi Helvetica font
 * so text renders cleanly and width measurements (`splitTextToSize`) are exact.
 */
export function sanitizePdfText(raw: unknown): string {
  const s = String(raw ?? '');
  if (!s) return '';
  return s
    .replace(/GH₵\s*/g, 'GHS ')
    .replace(/₵\s*/g, 'GHS ')
    .replace(/\u00A0/g, ' ')
    .replace(/[→⇒]/g, '->')
    .replace(/[←⇐]/g, '<-')
    .replace(/↔/g, '<->')
    .replace(/[−–—]/g, '-')
    .replace(/[•·●]/g, '|')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/…/g, '...')
    .replace(/[★☆]/g, '*')
    .replace(/[✓✔]/g, 'OK')
    .replace(/×/g, 'x')
    .replace(/÷/g, '/')
    // Strip any remaining non-WinAnsi symbols that inflate width or print gibberish
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, '');
}

/**
 * Wraps text strictly inside `maxWidth`, breaking extra-long unbroken tokens
 * (such as URLs or reference IDs) so words never bleed into adjacent columns.
 */
function wrapTextStrict(doc: jsPDF, raw: unknown, maxWidth: number): string[] {
  const safeW = Math.max(8, maxWidth);
  const text = sanitizePdfText(raw).trim();
  if (!text) return [''];

  const paragraphs = text.split(/\r?\n/);
  const out: string[] = [];

  for (const para of paragraphs) {
    if (!para.trim()) {
      out.push('');
      continue;
    }
    const words = para.split(/\s+/);
    const normalizedWords: string[] = [];
    for (const w of words) {
      if (doc.getTextWidth(w) <= safeW) {
        normalizedWords.push(w);
      } else {
        // Hard-break overly long single token
        let chunk = '';
        for (const ch of w) {
          if (chunk && doc.getTextWidth(chunk + ch) > safeW) {
            normalizedWords.push(chunk);
            chunk = ch;
          } else {
            chunk += ch;
          }
        }
        if (chunk) normalizedWords.push(chunk);
      }
    }
    const lines = doc.splitTextToSize(normalizedWords.join(' '), safeW) as string[];
    out.push(...lines);
  }
  return out.length > 0 ? out : [''];
}

/**
 * Safely embeds a base64 data-URL business logo inside a jsPDF document.
 * Uses a crisp white rounded tile when placed over dark header bands.
 */
export function addBusinessLogoToPdf(
  doc: jsPDF,
  logoUrl: string | undefined,
  x: number,
  y: number,
  size: number,
  opts?: { withWhiteTile?: boolean; radius?: number; padding?: number }
): boolean {
  if (!logoUrl || typeof logoUrl !== 'string') return false;
  const match = /^data:image\/(png|jpeg|jpg|webp);base64,/i.exec(logoUrl.trim());
  if (!match) return false;
  const rawFmt = match[1].toUpperCase();
  const fmt = rawFmt === 'JPG' ? 'JPEG' : (rawFmt as 'PNG' | 'JPEG' | 'WEBP');
  const pad = opts?.padding ?? (opts?.withWhiteTile ? size * 0.1 : 0);
  const radius = opts?.radius ?? size * 0.15;
  try {
    if (opts?.withWhiteTile) {
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(x, y, size, size, radius, radius, 'F');
    }
    const imgSize = Math.max(1, size - pad * 2);
    doc.addImage(logoUrl.trim(), fmt, x + pad, y + pad, imgSize, imgSize, undefined, 'FAST');
    return true;
  } catch {
    return false;
  }
}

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
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 15;
  const usableW = pageW - margin * 2;

  const drawBrandHeader = (): number => {
    const rightColW = 62;
    const gap = 8;
    const logoSize = 20;
    const hasLogoCandidate = Boolean(
      business?.logoUrl && /^data:image\/(png|jpeg|jpg|webp);base64,/i.test(business.logoUrl.trim())
    );
    const textStartX = hasLogoCandidate ? margin + logoSize + 5 : margin;
    const leftMaxW = Math.max(50, pageW - margin - rightColW - gap - textStartX);

    const bizName = sanitizePdfText(business?.name || "G'GAP Multi-System");
    doc.setFont('helvetica', 'bold');
    const nameFontSize = doc.getTextWidth(bizName) > leftMaxW * 1.35 ? 12.5 : 15;
    doc.setFontSize(nameFontSize);
    const nameLines = wrapTextStrict(doc, bizName, leftMaxW);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    const subParts = [business?.address, business?.phone, business?.email].filter(Boolean).join(' | ');
    const subLines = subParts ? wrapTextStrict(doc, subParts, leftMaxW) : [];
    const gpsLines = business?.ghanaPostGps
      ? wrapTextStrict(doc, `Ghana Post GPS: ${business.ghanaPostGps}`, leftMaxW)
      : [];

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    const titleLines = wrapTextStrict(doc, 'OFFICIAL PAYMENT RECEIPT', rightColW);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    const receiptNumLines = wrapTextStrict(doc, `Receipt #: ${payment.receiptNumber}`, rightColW);
    const dateLines = wrapTextStrict(doc, `Date: ${formatDate(payment.paymentDate)}`, rightColW);

    const leftH =
      8 +
      nameLines.length * (nameFontSize * 0.42 + 1) +
      (subLines.length ? subLines.length * 3.8 + 1 : 0) +
      (gpsLines.length ? gpsLines.length * 3.8 + 0.5 : 0);
    const rightH =
      8 + titleLines.length * 4.8 + receiptNumLines.length * 3.9 + dateLines.length * 3.9 + 2;
    const headerH = Math.max(32, leftH + 5, rightH + 5, hasLogoCandidate ? logoSize + 12 : 32);

    doc.setFillColor(124, 24, 92);
    doc.rect(0, 0, pageW, headerH, 'F');

    if (hasLogoCandidate) {
      addBusinessLogoToPdf(doc, business?.logoUrl, margin, (headerH - logoSize) / 2, logoSize, {
        withWhiteTile: true,
        radius: 3,
        padding: 1.8,
      });
    }

    doc.setTextColor(255, 255, 255);
    let ly = 11;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(nameFontSize);
    for (const line of nameLines) {
      doc.text(line, textStartX, ly);
      ly += nameFontSize * 0.42 + 1;
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    if (subLines.length) {
      ly += 0.6;
      for (const line of subLines) {
        doc.text(line, textStartX, ly);
        ly += 3.8;
      }
    }
    if (gpsLines.length) {
      ly += 0.4;
      for (const line of gpsLines) {
        doc.text(line, textStartX, ly);
        ly += 3.8;
      }
    }

    let ry = 11;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    for (const line of titleLines) {
      doc.text(line, pageW - margin, ry, { align: 'right' });
      ry += 4.8;
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    ry += 0.6;
    for (const line of receiptNumLines) {
      doc.text(line, pageW - margin, ry, { align: 'right' });
      ry += 3.9;
    }
    for (const line of dateLines) {
      doc.text(line, pageW - margin, ry, { align: 'right' });
      ry += 3.9;
    }

    return headerH;
  };

  let y = drawBrandHeader() + 8;

  // Confirmation strip (auto-wraps)
  const remaining = invoice
    ? Math.max(0, invoice.total - Number(invoice.creditApplied || 0) - invoice.paidAmount)
    : 0;
  const isPaidFull = invoice ? remaining <= 0.01 : true;
  const statusMsg = payment.isDebtRecovery
    ? isPaidFull
      ? 'STATUS: WRITTEN-OFF DEBT RECOVERY - SETTLED IN FULL'
      : `STATUS: WRITTEN-OFF DEBT RECOVERY - REMAINING: ${formatMoney(remaining, currency)}`
    : isPaidFull
    ? 'STATUS: PAYMENT CONFIRMED - INVOICE SETTLED IN FULL'
    : `STATUS: PAYMENT CONFIRMED - BALANCE DUE: ${formatMoney(remaining, currency)}`;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  const statusLines = wrapTextStrict(doc, statusMsg, usableW - 10);
  const stripH = Math.max(11, statusLines.length * 4.6 + 6);
  doc.setFillColor(236, 253, 245);
  doc.roundedRect(margin, y, usableW, stripH, 2, 2, 'F');
  doc.setTextColor(6, 95, 70);
  statusLines.forEach((line, i) => {
    doc.text(line, margin + 5, y + 6.8 + i * 4.6);
  });
  y += stripH + 8;

  // Customer & settlement metadata (wrapped inside each half-column)
  const colGap = 10;
  const metaColW = (usableW - colGap) / 2;
  const rightColX = margin + metaColW + colGap;

  const metaPairs: [[string, string], [string, string]][] = [
    [
      ['Received From', payment.customerName || '-'],
      ['Reference / ID', payment.reference || '-'],
    ],
    [
      ['Invoice Number', payment.invoiceNumber || '-'],
      ['Receipt Number', payment.receiptNumber || '-'],
    ],
    [
      ['Payment Method', (payment.method || '').replace(/_/g, ' ').toUpperCase() || '-'],
      ['Payment Date', formatDate(payment.paymentDate)],
    ],
  ];

  for (const [[lk, lv], [rk, rv]] of metaPairs) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    const lLines = wrapTextStrict(doc, lv, metaColW);
    const rLines = wrapTextStrict(doc, rv, metaColW);
    const rowLines = Math.max(lLines.length, rLines.length);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.setFontSize(8);
    doc.text(sanitizePdfText(lk).toUpperCase(), margin, y);
    doc.text(sanitizePdfText(rk).toUpperCase(), rightColX, y);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(24, 24, 27);
    doc.setFontSize(10);
    lLines.forEach((line, i) => doc.text(line, margin, y + 4.4 + i * 4.5));
    rLines.forEach((line, i) => doc.text(line, rightColX, y + 4.4 + i * 4.5));

    y += 4.4 + rowLines * 4.5 + 4.2;
  }

  y += 3;

  // Invoice line items table (multi-line wrapped + paginated)
  if (invoice && invoice.lines.length > 0) {
    const qtyW = 18;
    const unitW = 32;
    const totalW = 34;
    const descW = usableW - qtyW - unitW - totalW;

    const descX = margin + 2.5;
    const qtyRightX = margin + descW + qtyW - 2;
    const unitRightX = margin + descW + qtyW + unitW - 2;
    const totalRightX = margin + usableW - 2.5;

    const drawItemsHeader = () => {
      doc.setFillColor(244, 244, 248);
      doc.rect(margin, y, usableW, 8, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(71, 85, 105);
      doc.text('DESCRIPTION', descX, y + 5.3);
      doc.text('QTY', qtyRightX, y + 5.3, { align: 'right' });
      doc.text('UNIT', unitRightX, y + 5.3, { align: 'right' });
      doc.text('TOTAL', totalRightX, y + 5.3, { align: 'right' });
      y += 8;
    };

    drawItemsHeader();

    for (let idx = 0; idx < invoice.lines.length; idx += 1) {
      const line = invoice.lines[idx];
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      const descLines = wrapTextStrict(doc, line.description, descW - 5);
      const qtyTxt = sanitizePdfText(line.quantity);
      const unitTxt = sanitizePdfText(formatMoney(line.unitPrice, currency));
      const totalTxt = sanitizePdfText(formatMoney(line.total, currency));

      const lineH = 4.2;
      const rowH = Math.max(7.5, descLines.length * lineH + 3.4);

      if (y + rowH > pageH - 24) {
        doc.addPage();
        y = drawBrandHeader() + 8;
        drawItemsHeader();
      }

      if (idx % 2 === 1) {
        doc.setFillColor(250, 250, 252);
        doc.rect(margin, y, usableW, rowH, 'F');
      }

      doc.setTextColor(24, 24, 27);
      const textTopY = y + 4.8;
      descLines.forEach((dl, i) => doc.text(dl, descX, textTopY + i * lineH));
      doc.text(qtyTxt, qtyRightX, textTopY, { align: 'right' });
      doc.text(unitTxt, unitRightX, textTopY, { align: 'right' });
      doc.text(totalTxt, totalRightX, textTopY, { align: 'right' });

      doc.setDrawColor(226, 232, 240);
      doc.line(margin, y + rowH, margin + usableW, y + rowH);
      y += rowH;
    }
    y += 6;
  }

  // Highlighted amount paid card
  const creditApplied = Number(invoice?.creditApplied || 0);
  const creditedExcess = Number(payment.creditedAmount || 0);
  const summaryParts = invoice
    ? [
        `Invoice Total: ${formatMoney(invoice.total, currency)}`,
        ...(creditApplied > 0.01
          ? [`Account Credit Deducted: -${formatMoney(creditApplied, currency)}`]
          : []),
        `Total Paid to Date: ${formatMoney(invoice.paidAmount, currency)}`,
        `Balance Due: ${formatMoney(remaining, currency)}`,
        ...(creditedExcess > 0.01
          ? [`Excess Credited to Account: ${formatMoney(creditedExcess, currency)}`]
          : []),
      ]
    : creditedExcess > 0.01
    ? [`Excess Credited to Account: ${formatMoney(creditedExcess, currency)}`]
    : [];
  const summarySubText = summaryParts.length > 0 ? sanitizePdfText(summaryParts.join('  |  ')) : '';
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const summaryLines = summarySubText ? wrapTextStrict(doc, summarySubText, usableW - 12) : [];
  const cardH = Math.max(20, 14 + summaryLines.length * 4 + 3);

  if (y + cardH > pageH - 22) {
    doc.addPage();
    y = drawBrandHeader() + 8;
  }

  doc.setFillColor(250, 245, 255);
  doc.setDrawColor(124, 24, 92);
  doc.roundedRect(margin, y, usableW, cardH, 2.5, 2.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(71, 85, 105);
  doc.text('AMOUNT PAID NOW', margin + 6, y + 9.2);
  doc.setFontSize(15);
  doc.setTextColor(124, 24, 92);
  doc.text(sanitizePdfText(formatMoney(payment.amount, currency)), margin + usableW - 6, y + 10.2, {
    align: 'right',
  });

  if (summaryLines.length > 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    summaryLines.forEach((sl, i) => doc.text(sl, margin + 6, y + 16.5 + i * 4));
  }
  y += cardH + 6;

  if (payment.notes) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    const noteLines = wrapTextStrict(doc, `Notes: ${payment.notes}`, usableW);
    if (y + noteLines.length * 4 > pageH - 20) {
      doc.addPage();
      y = drawBrandHeader() + 8;
    }
    noteLines.forEach((nl) => {
      doc.text(nl, margin, y);
      y += 4;
    });
    y += 4;
  }

  // Authorized CEO Signature & Company Stamp block
  try {
    const [sigAsset, stampAsset] = await Promise.all([
      preparePdfImageAsset(business?.signatureUrl, { maxDim: 640 }),
      preparePdfImageAsset(business?.stampUrl, { maxDim: 640 }),
    ]);
    if (sigAsset || stampAsset || business?.signatoryName) {
      const sigBlockTop = y + 4;
      const boxH = 38;
      if (sigBlockTop + 32 + boxH > pageH - 12) {
        doc.addPage();
        y = drawBrandHeader() + 10;
      }
      const sigLineY = Math.max(y + 20, pageH - 38 - 28);
      const sigCenterX = pageW - margin - 32;
      drawSignatureAndStampOnPdf(doc, {
        signature: sigAsset,
        stamp: stampAsset,
        lineCenterX: sigCenterX,
        lineY: sigLineY,
        lineWidth: 52,
        sigMaxW: 38,
        sigMaxH: 14,
        stampMaxSize: 24,
      });
      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.3);
      doc.line(sigCenterX - 26, sigLineY, sigCenterX + 26, sigLineY);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.2);
      doc.setTextColor(24, 24, 27);
      doc.text(
        sanitizePdfText(business?.signatoryName || business?.name || 'Authorized Signatory'),
        sigCenterX,
        sigLineY + 4,
        { align: 'center' }
      );
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(100, 116, 139);
      doc.text(
        sanitizePdfText(business?.signatoryTitle || 'Authorized Signatory'),
        sigCenterX,
        sigLineY + 7.5,
        { align: 'center' }
      );
      y = sigLineY + 10;
    }
  } catch {
    // Skip safely if image load fails
  }

  // QR codes for receipt verification & customer service rating
  try {
    const [receiptQr, reviewQr] = await Promise.all([
      QRCode.toDataURL(receiptUrl, { width: 200, margin: 1 }),
      QRCode.toDataURL(reviewUrl, { width: 200, margin: 1 }),
    ]);

    const boxH = 38;
    if (y + boxH + 14 > pageH) {
      doc.addPage();
      y = drawBrandHeader() + 10;
    }

    const boxY = Math.max(y + 4, pageH - boxH - 20);
    const boxGap = 6;
    const boxW = (usableW - boxGap) / 2;
    const qrSize = 24;
    const linkMaxW = boxW - qrSize - 11;

    // Left QR box
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(margin, boxY, boxW, boxH, 2, 2, 'D');
    doc.addImage(receiptQr, 'PNG', margin + 4, boxY + (boxH - qrSize) / 2, qrSize, qrSize);
    const leftTextX = margin + qrSize + 8;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(24, 24, 27);
    doc.text('Verify / Download Receipt', leftTextX, boxY + 11);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text('Scan QR or open link:', leftTextX, boxY + 16);
    const recUrlLines = wrapTextStrict(doc, receiptUrl, linkMaxW).slice(0, 3);
    recUrlLines.forEach((ul, i) => {
      doc.textWithLink(ul, leftTextX, boxY + 20.5 + i * 3.4, { url: receiptUrl });
    });

    // Right QR box
    const rightBoxX = margin + boxW + boxGap;
    doc.roundedRect(rightBoxX, boxY, boxW, boxH, 2, 2, 'D');
    doc.addImage(reviewQr, 'PNG', rightBoxX + 4, boxY + (boxH - qrSize) / 2, qrSize, qrSize);
    const rightTextX = rightBoxX + qrSize + 8;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(124, 24, 92);
    doc.text('Rate Our Service', rightTextX, boxY + 11);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text('Share feedback for management:', rightTextX, boxY + 16);
    const revUrlLines = wrapTextStrict(doc, reviewUrl, linkMaxW).slice(0, 3);
    revUrlLines.forEach((ul, i) => {
      doc.textWithLink(ul, rightTextX, boxY + 20.5 + i * 3.4, { url: reviewUrl });
    });
  } catch {
    // Fallback if QR rendering unavailable
  }

  // Footer across all pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    const footerTxt = sanitizePdfText(
      `Thank you for your business with ${business?.name || "G'GAP"}. Computer-generated official receipt.`
    );
    doc.text(footerTxt, margin, pageH - 8);
    if (totalPages > 1) {
      doc.text(`Page ${p} of ${totalPages}`, pageW - margin, pageH - 8, { align: 'right' });
    }
  }

  doc.save(`GGAP-Receipt-${payment.receiptNumber}.pdf`);
}

export async function downloadCounterQrPosterPdf(opts: {
  business: Business;
  qrUrl: string;
}): Promise<void> {
  const { business, qrUrl } = opts;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const hasLogo = Boolean(
    business.logoUrl && /^data:image\/(png|jpeg|jpg|webp);base64,/i.test(business.logoUrl.trim())
  );

  // Reserve space for logo on left so centered title never touches logo
  const textAreaMaxW = hasLogo ? pageW - 96 : pageW - 32;
  const cleanName = sanitizePdfText(business.name);
  doc.setFont('helvetica', 'bold');
  const titleSize = doc.getTextWidth(cleanName) > textAreaMaxW * 1.1 ? 16 : 20;
  doc.setFontSize(titleSize);
  const nameLines = wrapTextStrict(doc, cleanName, textAreaMaxW);
  const headerH = Math.max(44, 24 + nameLines.length * (titleSize * 0.42 + 1.5));

  doc.setFillColor(124, 24, 92);
  doc.rect(0, 0, pageW, headerH, 'F');
  if (hasLogo) {
    addBusinessLogoToPdf(doc, business.logoUrl, 16, (headerH - 26) / 2, 26, {
      withWhiteTile: true,
      radius: 3.5,
      padding: 2.5,
    });
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(titleSize);
  let hy = 18;
  for (const nl of nameLines) {
    doc.text(nl, pageW / 2, hy, { align: 'center' });
    hy += titleSize * 0.42 + 1.5;
  }
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.text('SCAN QR CODE TO PAY YOUR INVOICE ONLINE', pageW / 2, headerH - 9, { align: 'center' });

  const qrData = await QRCode.toDataURL(qrUrl, { width: 520, margin: 2 });
  const qrSize = 108;
  const qrTop = headerH + 16;
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect((pageW - qrSize - 16) / 2, qrTop, qrSize + 16, qrSize + 16, 4, 4, 'D');
  doc.addImage(qrData, 'PNG', (pageW - qrSize) / 2, qrTop + 8, qrSize, qrSize);

  let y = qrTop + qrSize + 30;
  doc.setTextColor(24, 24, 27);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('Instant Mobile Money & Card Checkout', pageW / 2, y, { align: 'center' });
  y += 10;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  const step1 = wrapTextStrict(
    doc,
    '1. Point your phone camera at the QR code above  |  2. Select your invoice & approve payment',
    pageW - 36
  );
  for (const line of step1) {
    doc.text(line, pageW / 2, y, { align: 'center' });
    y += 5.5;
  }
  y += 1.5;
  const step3 = wrapTextStrict(
    doc,
    '3. Receive your instant receipt download link & service rating link',
    pageW - 36
  );
  for (const line of step3) {
    doc.text(line, pageW / 2, y, { align: 'center' });
    y += 5.5;
  }

  if (business.paymentSettings?.momoMerchantNumber) {
    y += 6;
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(30, y, pageW - 60, 18, 3, 3, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(124, 24, 92);
    doc.text(
      sanitizePdfText(
        `${business.paymentSettings.momoMerchantNetwork || 'MTN MoMo'}: ${business.paymentSettings.momoMerchantNumber}`
      ),
      pageW / 2,
      y + 11.2,
      { align: 'center' }
    );
    y += 24;
  } else {
    y += 10;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(100, 116, 139);
  const urlLines = wrapTextStrict(doc, qrUrl, pageW - 40);
  urlLines.forEach((ul, i) => {
    doc.textWithLink(ul, pageW / 2, y + i * 4.2, { url: qrUrl, align: 'center' });
  });

  doc.save(`${business.name.replace(/[^a-z0-9]+/gi, '-')}-QR-Pay-Poster.pdf`);
}

export interface ReportPdfRow {
  cells: string[];
  isSection?: boolean;
  isTotal?: boolean;
  highlight?: 'positive' | 'negative';
}

function looksNumericCell(raw: string): boolean {
  const s = sanitizePdfText(raw).trim();
  if (!s || s === '-' || s === 'N/A') return true;
  return /^[+-]?(?:GHS|USD|EUR|GBP|\$)?\s*[\d,]+(?:\.\d+)?\s*%?$/i.test(s);
}

function computeSmartColumnLayout(
  doc: jsPDF,
  headers: string[],
  rows: ReportPdfRow[],
  usableW: number
): { widths: number[]; aligns: ('left' | 'right')[] } {
  const colCount = Math.max(1, headers.length);
  if (colCount === 1) return { widths: [usableW], aligns: ['left'] };

  const sampleRows = rows.filter((r) => !r.isSection).slice(0, 80);
  const aligns: ('left' | 'right')[] = headers.map((h, i) => {
    if (i === 0) return 'left';
    const headerHintNumeric =
      /amount|total|balance|price|cost|qty|quantity|debit|credit|variance|paid|due|net|gross|tax|paye|ssnit|ghs|usd|%|rate|count|sales|expense|profit|cash|momo|bank|in|out/i.test(
        h
      );
    const nonEmpty = sampleRows
      .map((r) => String(r.cells[i] ?? '').trim())
      .filter((v) => v && v !== '-' && v !== '—');
    if (nonEmpty.length === 0) return headerHintNumeric ? 'right' : 'left';
    const numericRatio = nonEmpty.filter(looksNumericCell).length / nonEmpty.length;
    return numericRatio >= 0.65 || (headerHintNumeric && numericRatio >= 0.4) ? 'right' : 'left';
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  const desired = headers.map((h, i) => {
    doc.setFont('helvetica', 'bold');
    const hw = doc.getTextWidth(sanitizePdfText(h)) + 6;
    doc.setFont('helvetica', 'normal');
    let maxW = hw;
    let sumW = 0;
    let count = 0;
    for (const r of sampleRows) {
      const txt = sanitizePdfText(r.cells[i] ?? '').trim();
      if (!txt) continue;
      const w = doc.getTextWidth(txt) + 6;
      if (w > maxW) maxW = w;
      sumW += w;
      count += 1;
    }
    const avgW = count > 0 ? sumW / count : hw;
    // Numeric columns get their full max width (capped); text columns blend avg + max so they wrap gracefully
    if (aligns[i] === 'right') {
      return Math.min(Math.max(hw, maxW + 2), usableW * 0.28);
    }
    return Math.min(Math.max(hw, avgW * 1.35, Math.min(maxW, usableW * 0.46)), usableW * 0.56);
  });

  const minW = Math.min(18, usableW / colCount);
  const clamped = desired.map((w) => Math.max(minW, w));
  const totalDesired = clamped.reduce((s, w) => s + w, 0);

  const widths = clamped.map((w) => (w / totalDesired) * usableW);
  return { widths, aligns };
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
  const colCount = Math.max(1, headers.length);
  const orientation = colCount >= 6 ? 'landscape' : 'portrait';
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 12;
  const usableW = pageW - margin * 2;
  const footerReserve = 14;
  const cellPadX = 2.2;

  const { widths: colWidths, aligns: colAligns } = computeSmartColumnLayout(
    doc,
    headers,
    rows,
    usableW
  );
  const colX = (idx: number) => {
    let x = margin;
    for (let i = 0; i < idx; i += 1) x += colWidths[i];
    return x;
  };

  const drawHeader = (): number => {
    const logoSize = 18;
    const hasLogoCandidate = Boolean(
      business?.logoUrl && /^data:image\/(png|jpeg|jpg|webp);base64,/i.test(business.logoUrl.trim())
    );
    const textX = hasLogoCandidate ? margin + logoSize + 4.5 : margin;
    const rightColW = usableW * 0.42;
    const gap = 8;
    const leftMaxW = Math.max(45, pageW - margin - rightColW - gap - textX);

    const bizName = sanitizePdfText(business?.name || "G'GAP Multi-System");
    doc.setFont('helvetica', 'bold');
    const nameSize = doc.getTextWidth(bizName) > leftMaxW * 1.25 ? 11.5 : 13.5;
    doc.setFontSize(nameSize);
    const nameLines = wrapTextStrict(doc, bizName, leftMaxW);

    const meta = [
      business?.address,
      business?.registrationNumber || business?.taxId,
      business?.phone,
      business?.email,
    ]
      .filter(Boolean)
      .join(' | ');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    const metaLines = meta ? wrapTextStrict(doc, meta, leftMaxW) : [];

    doc.setFont('helvetica', 'bold');
    const titleSize = 11;
    doc.setFontSize(titleSize);
    const titleLines = wrapTextStrict(doc, reportTitle, rightColW);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    const periodLines = periodLabel ? wrapTextStrict(doc, periodLabel, rightColW) : [];

    const leftH =
      8 +
      nameLines.length * (nameSize * 0.4 + 1) +
      (metaLines.length ? metaLines.length * 3.5 + 1 : 0);
    const rightH =
      8 +
      titleLines.length * 4.6 +
      (periodLines.length ? periodLines.length * 3.5 + 1 : 0);
    const headerH = Math.max(28, leftH + 4.5, rightH + 4.5, hasLogoCandidate ? logoSize + 9 : 28);

    doc.setFillColor(124, 24, 92);
    doc.rect(0, 0, pageW, headerH, 'F');

    if (hasLogoCandidate) {
      addBusinessLogoToPdf(doc, business?.logoUrl, margin, (headerH - logoSize) / 2, logoSize, {
        withWhiteTile: true,
        radius: 2.5,
        padding: 1.6,
      });
    }

    doc.setTextColor(255, 255, 255);
    let ly = 10.2;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(nameSize);
    for (const line of nameLines) {
      doc.text(line, textX, ly);
      ly += nameSize * 0.4 + 1;
    }
    if (metaLines.length) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.8);
      ly += 0.6;
      for (const line of metaLines) {
        doc.text(line, textX, ly);
        ly += 3.5;
      }
    }

    let ry = 10.2;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(titleSize);
    for (const line of titleLines) {
      doc.text(line, pageW - margin, ry, { align: 'right' });
      ry += 4.6;
    }
    if (periodLines.length) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.8);
      ry += 0.6;
      for (const line of periodLines) {
        doc.text(line, pageW - margin, ry, { align: 'right' });
        ry += 3.5;
      }
    }

    return headerH;
  };

  let y = drawHeader() + 6;

  const drawTableHeader = () => {
    doc.setFont('helvetica', 'bold');
    const hdrFont = colCount >= 7 ? 7.2 : 7.8;
    doc.setFontSize(hdrFont);
    const hdrLineH = 3.6;

    const wrappedHeaders = headers.map((h, i) =>
      wrapTextStrict(doc, sanitizePdfText(h).toUpperCase(), colWidths[i] - cellPadX * 2)
    );
    const maxLines = Math.max(1, ...wrappedHeaders.map((l) => l.length));
    const hdrH = Math.max(7.5, maxLines * hdrLineH + 3.6);

    doc.setFillColor(241, 245, 249);
    doc.rect(margin, y, usableW, hdrH, 'F');
    doc.setDrawColor(203, 213, 225);
    doc.line(margin, y, margin + usableW, y);
    doc.line(margin, y + hdrH, margin + usableW, y + hdrH);

    doc.setTextColor(51, 65, 85);
    const startTextY = y + 4.4;
    wrappedHeaders.forEach((lines, i) => {
      const xLeft = colX(i) + cellPadX;
      const xRight = colX(i) + colWidths[i] - cellPadX;
      lines.forEach((ln, li) => {
        if (colAligns[i] === 'right') {
          doc.text(ln, xRight, startTextY + li * hdrLineH, { align: 'right' });
        } else {
          doc.text(ln, xLeft, startTextY + li * hdrLineH);
        }
      });
    });

    y += hdrH;
  };

  drawTableHeader();

  let bodyRowIdx = 0;
  const baseFont = colCount >= 8 ? 7.0 : colCount >= 6 ? 7.5 : 8.1;
  const totalFont = baseFont + 0.4;
  const lineH = baseFont * 0.46 + 0.35;

  for (const row of rows) {
    if (row.isSection) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      const secLines = wrapTextStrict(
        doc,
        sanitizePdfText(row.cells[0] || '').toUpperCase(),
        usableW - cellPadX * 2
      );
      const secH = Math.max(7.2, secLines.length * 3.8 + 3.2);
      if (y + secH + 8 > pageH - footerReserve) {
        doc.addPage();
        y = drawHeader() + 6;
        drawTableHeader();
      }
      doc.setFillColor(248, 242, 247);
      doc.rect(margin, y, usableW, secH, 'F');
      doc.setDrawColor(225, 205, 220);
      doc.line(margin, y + secH, margin + usableW, y + secH);
      doc.setTextColor(124, 24, 92);
      secLines.forEach((ln, li) => {
        doc.text(ln, margin + cellPadX, y + 4.7 + li * 3.8);
      });
      y += secH;
      bodyRowIdx = 0;
      continue;
    }

    doc.setFont('helvetica', row.isTotal ? 'bold' : 'normal');
    doc.setFontSize(row.isTotal ? totalFont : baseFont);

    const wrappedCells = headers.map((_, i) =>
      wrapTextStrict(doc, row.cells[i] ?? '', colWidths[i] - cellPadX * 2)
    );
    const maxLines = Math.max(1, ...wrappedCells.map((l) => l.length));
    const rowH = Math.max(6.4, maxLines * lineH + 2.8);

    if (y + rowH > pageH - footerReserve) {
      doc.addPage();
      y = drawHeader() + 6;
      drawTableHeader();
      doc.setFont('helvetica', row.isTotal ? 'bold' : 'normal');
      doc.setFontSize(row.isTotal ? totalFont : baseFont);
    }

    if (row.isTotal) {
      doc.setFillColor(246, 247, 250);
      doc.rect(margin, y, usableW, rowH, 'F');
      doc.setDrawColor(148, 163, 184);
      doc.line(margin, y, margin + usableW, y);
    } else if (bodyRowIdx % 2 === 1) {
      doc.setFillColor(251, 251, 253);
      doc.rect(margin, y, usableW, rowH, 'F');
    }

    if (row.highlight === 'negative') doc.setTextColor(185, 28, 28);
    else if (row.highlight === 'positive') doc.setTextColor(6, 95, 70);
    else doc.setTextColor(24, 24, 27);

    const textBaseY = y + lineH + 0.55;
    wrappedCells.forEach((lines, i) => {
      const xLeft = colX(i) + cellPadX;
      const xRight = colX(i) + colWidths[i] - cellPadX;
      lines.forEach((ln, li) => {
        if (colAligns[i] === 'right') {
          doc.text(ln, xRight, textBaseY + li * lineH, { align: 'right' });
        } else {
          doc.text(ln, xLeft, textBaseY + li * lineH);
        }
      });
    });

    doc.setDrawColor(row.isTotal ? 148 : 232, row.isTotal ? 163 : 235, row.isTotal ? 184 : 240);
    doc.line(margin, y + rowH, margin + usableW, y + rowH);
    y += rowH;
    bodyRowIdx += 1;
  }

  // Page footers
  const generatedStamp = new Date().toLocaleString('en-GB', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, pageH - 11, margin + usableW, pageH - 11);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text(
      sanitizePdfText(`${business?.name || "G'GAP"}  |  Generated ${generatedStamp}`),
      margin,
      pageH - 6.8
    );
    doc.text(`Page ${p} of ${totalPages}`, pageW - margin, pageH - 6.8, { align: 'right' });
  }

  doc.save(`${(business?.name || 'GGAP').replace(/[^a-z0-9]+/gi, '-')}-${filenameSlug}.pdf`);
}
