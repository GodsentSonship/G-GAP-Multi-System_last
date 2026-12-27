import { jsPDF } from 'jspdf';
import type { Business, GlobalSettings } from '../types/ggap';
import { formatDate, getBusinessAbbreviation } from './format';
import { resolveBusinessInvoiceTheme, type BusinessInvoiceTheme } from './invoicePdf';
import {
  drawSignatureAndStampOnPdf,
  preparePdfImageAsset,
  type PreparedPdfImage,
} from './pdfAssets';
import { sanitizePdfText } from './receiptPdf';

function wrapLetterText(doc: jsPDF, raw: string, maxW: number): string[] {
  const safe = sanitizePdfText(raw).trim();
  if (!safe) return [];
  const words = safe.split(/\s+/);
  const norm: string[] = [];
  for (const w of words) {
    if (doc.getTextWidth(w) <= maxW) {
      norm.push(w);
    } else {
      let chunk = '';
      for (const ch of w) {
        if (chunk && doc.getTextWidth(chunk + ch) > maxW) {
          norm.push(chunk);
          chunk = ch;
        } else {
          chunk += ch;
        }
      }
      if (chunk) norm.push(chunk);
    }
  }
  return doc.splitTextToSize(norm.join(' '), maxW) as string[];
}

function drawLetterheadFrame(doc: jsPDF, theme: BusinessInvoiceTheme) {
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  // Crisp executive top accent bar (brand color + black split)
  doc.setFillColor(...theme.rgb);
  doc.rect(0, 0, pageW * 0.68, 5.2, 'F');
  doc.setFillColor(...theme.dark);
  doc.rect(pageW * 0.68, 0, pageW * 0.32, 5.2, 'F');

  // Subtle vertical spine stripe along left margin
  doc.setFillColor(...theme.rgb);
  doc.rect(0, 5.2, 3.2, pageH * 0.45, 'F');
  doc.setFillColor(...theme.dark);
  doc.rect(0, 5.2 + pageH * 0.45, 3.2, pageH, 'F');

  // Crisp bottom accent rule
  doc.setFillColor(...theme.rgb);
  doc.rect(0, pageH - 4.2, pageW * 0.35, 4.2, 'F');
  doc.setFillColor(...theme.dark);
  doc.rect(pageW * 0.35, pageH - 4.2, pageW * 0.65, 4.2, 'F');
}

function drawBadge(
  doc: jsPDF,
  cx: number,
  cy: number,
  kind: 'phone' | 'mail' | 'globe' | 'pin',
  theme: BusinessInvoiceTheme
) {
  doc.setFillColor(...theme.rgb);
  doc.circle(cx, cy, 2.2, 'F');
  doc.setDrawColor(255, 255, 255);
  doc.setFillColor(255, 255, 255);
  doc.setLineWidth(0.3);
  if (kind === 'phone') {
    doc.line(cx - 0.8, cy - 0.7, cx + 0.8, cy + 0.7);
    doc.circle(cx - 0.8, cy - 0.7, 0.25, 'F');
    doc.circle(cx + 0.8, cy + 0.7, 0.25, 'F');
  } else if (kind === 'mail') {
    doc.rect(cx - 1.05, cy - 0.68, 2.1, 1.36, 'S');
    doc.line(cx - 1.05, cy - 0.68, cx, cy + 0.1);
    doc.line(cx + 1.05, cy - 0.68, cx, cy + 0.1);
  } else if (kind === 'globe') {
    doc.circle(cx, cy, 0.98, 'S');
    doc.ellipse(cx, cy, 0.45, 0.98, 'S');
    doc.line(cx - 0.95, cy, cx + 0.95, cy);
  } else {
    doc.circle(cx, cy - 0.25, 0.62, 'S');
    doc.line(cx, cy + 0.38, cx, cy + 1.02);
  }
}

function drawLetterWatermark(
  doc: jsPDF,
  logo: PreparedPdfImage | null,
  abbr: string,
  theme: BusinessInvoiceTheme
) {
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const cx = pageW / 2;
  const cy = pageH * 0.56;

  if (logo) {
    const maxW = 104;
    const maxH = 104;
    let w = maxW;
    let h = w / logo.aspect;
    if (h > maxH) {
      h = maxH;
      w = h * logo.aspect;
    }
    try {
      doc.addImage(logo.watermarkDataUrl, 'PNG', cx - w / 2, cy - h / 2, w, h, undefined, 'FAST');
      return;
    } catch {
      // Fallback below
    }
  }

  if (typeof document !== 'undefined') {
    try {
      const c = document.createElement('canvas');
      c.width = 720;
      c.height = 420;
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.translate(c.width / 2, c.height / 2);
        ctx.rotate((-24 * Math.PI) / 180);
        ctx.globalAlpha = 0.065;
        ctx.fillStyle = theme.hex;
        ctx.font = 'bold 185px Helvetica, Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(abbr, 0, 0);
        doc.addImage(c.toDataURL('image/png'), 'PNG', cx - 64, cy - 37.3, 128, 74.6, undefined, 'FAST');
      }
    } catch {
      // Skip safely
    }
  }
}

export interface OfficialLetterheadOptions {
  business?: Business | null;
  allBusinesses?: Business[];
  globalSettings?: Partial<GlobalSettings> | null;
  letterKindLabel?: string; // e.g. 'OFFER OF EMPLOYMENT' | 'LETTER OF APPOINTMENT' | 'ADMISSION OFFER'
  referenceNo?: string;
  date?: string;
  recipientName?: string;
  recipientLines?: string[];
  subject: string;
  body: string;
  filename: string;
  signatoryNameOverride?: string;
  signatoryTitleOverride?: string;
}

/**
 * Generates a professionally designed executive Business Letterhead PDF complete with:
 * - Distinct per-business color & crisp frame
 * - Bold business logo, name, tagline, registration/TIN, address & contact badges
 * - Subtle centered logo watermark
 * - Structured Ref/Date/Recipient/Subject block
 * - Multi-page pagination
 * - CEO Signature & Company Stamp
 * - Branded contact footer bar
 */
export async function downloadOfficialLetterheadPdf(
  opts: OfficialLetterheadOptions
): Promise<void> {
  const { business, allBusinesses, globalSettings } = opts;
  const theme = resolveBusinessInvoiceTheme(business, allBusinesses);
  const abbr = getBusinessAbbreviation(
    business?.id || '',
    allBusinesses || (business ? [business] : [])
  );

  const logoSrc = business?.logoUrl || globalSettings?.logoUrl;
  const sigSrc = business?.signatureUrl || globalSettings?.signatureUrl;
  const stampSrc = business?.stampUrl || globalSettings?.stampUrl;

  const [logo, signature, stamp] = await Promise.all([
    preparePdfImageAsset(logoSrc, { maxDim: 640, watermarkAlpha: 0.06 }),
    preparePdfImageAsset(sigSrc, { maxDim: 640 }),
    preparePdfImageAsset(stampSrc, { maxDim: 640 }),
  ]);

  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const pageW = doc.internal.pageSize.getWidth(); // 210
  const pageH = doc.internal.pageSize.getHeight(); // 297
  const marginX = 18;
  const usableW = pageW - marginX * 2; // 174

  const bizName = sanitizePdfText(business?.name || globalSettings?.groupName || "G'GAP Group").toUpperCase();
  const bizTagline = sanitizePdfText(
    business?.tradingName &&
      business.tradingName.trim().toLowerCase() !== (business.name || '').trim().toLowerCase()
      ? business.tradingName
      : business?.slogan || globalSettings?.tagline || ''
  ).toUpperCase();
  const regLine = [
    business?.registrationNumber ? `Reg: ${business.registrationNumber}` : '',
    business?.taxId ? `TIN: ${business.taxId}` : '',
  ]
    .filter(Boolean)
    .join('  |  ');

  const signatoryName =
    opts.signatoryNameOverride ||
    business?.signatoryName ||
    globalSettings?.signatoryName ||
    'Chief Executive Officer';
  const signatoryTitle =
    opts.signatoryTitleOverride ||
    business?.signatoryTitle ||
    globalSettings?.signatoryTitle ||
    `${business?.name || globalSettings?.groupName || "G'GAP Group"}`;

  // --- PAGE 1 HEADER (Executive Letterhead) ---
  drawLetterheadFrame(doc, theme);

  const drawMainLetterHeader = (): number => {
    const leftW = 100;
    const rightStartX = marginX + leftW + 6;
    const rightW = pageW - marginX - rightStartX;

    let textStartX = marginX;
    let logoBottom = 14;
    if (logo) {
      const maxW = logo.aspect > 1.35 ? 34 : 24;
      const maxH = 22;
      let w = maxW;
      let h = w / logo.aspect;
      if (h > maxH) {
        h = maxH;
        w = h * logo.aspect;
      }
      doc.addImage(logo.dataUrl, 'PNG', marginX, 13 + (maxH - h) / 2, w, h, undefined, 'FAST');
      textStartX = marginX + w + 4.5;
      logoBottom = Math.max(logoBottom, 13 + maxH);
    } else {
      const size = 20;
      doc.setFillColor(...theme.rgb);
      doc.roundedRect(marginX, 14, size, size, 3, 3, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.text(abbr, marginX + size / 2, 14 + size / 2 + 4, { align: 'center' });
      textStartX = marginX + size + 4.5;
      logoBottom = 34;
    }

    const nameW = Math.max(40, marginX + leftW - textStartX);
    doc.setFont('helvetica', 'bold');
    let fontSize = 16.5;
    while (fontSize > 11 && doc.setFontSize(fontSize).getTextWidth(bizName) > nameW * 1.95) {
      fontSize -= 0.75;
    }
    doc.setFontSize(fontSize);
    doc.setTextColor(...theme.dark);
    const nameLines = wrapLetterText(doc, bizName, nameW).slice(0, 2);
    let ly = 18;
    for (const ln of nameLines) {
      doc.text(ln, textStartX, ly);
      ly += fontSize * 0.42;
    }

    if (bizTagline) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(80, 86, 96);
      const tLines = wrapLetterText(doc, bizTagline, nameW).slice(0, 2);
      for (const ln of tLines) {
        doc.text(ln, textStartX, ly + 1);
        ly += 3.3;
      }
    }
    if (regLine) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(...theme.rgb);
      doc.text(wrapLetterText(doc, regLine, nameW)[0] || '', textStartX, ly + 1.8);
      ly += 3.5;
    }

    // Right column: contacts with crisp circular color badges
    let ry = 15.5;
    const contacts: Array<{ kind: 'phone' | 'mail' | 'globe' | 'pin'; text: string }> = [];
    const phone = business?.phone || globalSettings?.phone;
    const email = business?.email || globalSettings?.email;
    const addr = [business?.address || globalSettings?.address, business?.ghanaPostGps || globalSettings?.ghanaPostGps]
      .filter(Boolean)
      .join(', ');
    if (phone) contacts.push({ kind: 'phone', text: phone });
    if (email) contacts.push({ kind: 'mail', text: email });
    if (business?.website) contacts.push({ kind: 'globe', text: business.website });
    if (addr) contacts.push({ kind: 'pin', text: addr });

    for (const c of contacts.slice(0, 4)) {
      drawBadge(doc, pageW - marginX - 2.2, ry - 0.9, c.kind, theme);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.8);
      doc.setTextColor(38, 42, 48);
      const wrapped = wrapLetterText(doc, c.text, rightW - 7)[0] || '';
      doc.text(wrapped, pageW - marginX - 6.8, ry, { align: 'right' });
      ry += 4.9;
    }

    const lineY = Math.max(logoBottom + 3.5, ly + 4.5, ry + 1.5, 38);
    // Double executive rule: bold brand stripe + hairline charcoal rule
    doc.setFillColor(...theme.rgb);
    doc.rect(marginX, lineY, usableW * 0.42, 1.1, 'F');
    doc.setFillColor(...theme.dark);
    doc.rect(marginX + usableW * 0.42, lineY, usableW * 0.58, 0.55, 'F');

    return lineY + 8;
  };

  let y = drawMainLetterHeader();

  // Optional category eyebrow badge
  if (opts.letterKindLabel) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    const label = sanitizePdfText(opts.letterKindLabel).toUpperCase();
    const bw = doc.getTextWidth(label) + 8;
    doc.setFillColor(...theme.softTint);
    doc.roundedRect(marginX, y - 3.5, bw, 6.2, 1.4, 1.4, 'F');
    doc.setTextColor(...theme.rgb);
    doc.text(label, marginX + 4, y + 0.7);
    y += 7;
  }

  // Reference & Date row
  const letterDate = opts.date ? formatDate(opts.date) : formatDate(new Date().toISOString().slice(0, 10));
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  if (opts.referenceNo) {
    doc.setTextColor(...theme.rgb);
    doc.text('Our Ref: ', marginX, y);
    const refLblW = doc.getTextWidth('Our Ref: ');
    doc.setTextColor(...theme.dark);
    doc.text(sanitizePdfText(opts.referenceNo), marginX + refLblW, y);
  }
  doc.setTextColor(...theme.rgb);
  const dateStr = sanitizePdfText(letterDate);
  doc.setFont('helvetica', 'bold');
  const dValW = doc.getTextWidth(dateStr);
  doc.text('Date:', pageW - marginX - dValW - 1.5, y, { align: 'right' });
  doc.setTextColor(...theme.dark);
  doc.text(dateStr, pageW - marginX, y, { align: 'right' });
  y += 8;

  // Recipient Address Block
  if (opts.recipientName) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.8);
    doc.setTextColor(...theme.dark);
    doc.text(sanitizePdfText(opts.recipientName), marginX, y);
    y += 4.5;
    if (opts.recipientLines && opts.recipientLines.length > 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.8);
      doc.setTextColor(65, 70, 78);
      for (const rl of opts.recipientLines.filter(Boolean).slice(0, 4)) {
        for (const ln of wrapLetterText(doc, rl, 110)) {
          doc.text(ln, marginX, y);
          y += 4;
        }
      }
    }
    y += 4;
  }

  // Subject Bar (subtle brand tint with bold left accent)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.8);
  const subjectLines = wrapLetterText(doc, opts.subject, usableW - 10);
  const subjH = Math.max(9.5, subjectLines.length * 4.8 + 4.8);
  doc.setFillColor(...theme.softTint);
  doc.rect(marginX, y, usableW, subjH, 'F');
  doc.setFillColor(...theme.rgb);
  doc.rect(marginX, y, 1.8, subjH, 'F');
  doc.setTextColor(...theme.dark);
  subjectLines.forEach((ln, idx) => {
    doc.text(ln, marginX + 5.2, y + 6.1 + idx * 4.8);
  });
  y += subjH + 8;

  // Body Text with crisp multi-page flow
  const footerReserve = 24;
  const maxBodyY = pageH - footerReserve;

  const drawContinuationHeader = () => {
    drawLetterheadFrame(doc, theme);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...theme.dark);
    doc.text(bizName, marginX, 16);
    doc.setTextColor(...theme.rgb);
    doc.setFontSize(8.5);
    doc.text(
      sanitizePdfText(opts.referenceNo || opts.letterKindLabel || 'OFFICIAL CORRESPONDENCE'),
      pageW - marginX,
      16,
      { align: 'right' }
    );
    doc.setDrawColor(...theme.rgb);
    doc.setLineWidth(0.35);
    doc.line(marginX, 19, pageW - marginX, 19);
    y = 28;
  };

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(32, 36, 42);

  const paragraphs = sanitizePdfText(opts.body).split(/\r?\n/);
  for (const para of paragraphs) {
    if (!para.trim()) {
      y += 4.2;
      continue;
    }
    const lines = wrapLetterText(doc, para, usableW);
    for (const ln of lines) {
      if (y > maxBodyY) {
        drawLetterWatermark(doc, logo, abbr, theme);
        doc.addPage();
        drawContinuationHeader();
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(10);
        doc.setTextColor(32, 36, 42);
      }
      doc.text(ln, marginX, y);
      y += 5.1;
    }
    y += 1.8;
  }

  // Signature & Company Stamp Block
  const sigBlockH = 40;
  if (y + sigBlockH > maxBodyY) {
    drawLetterWatermark(doc, logo, abbr, theme);
    doc.addPage();
    drawContinuationHeader();
  }

  y = Math.max(y + 10, Math.min(pageH - 64, y + 12));
  const sigLineY = y + 18;
  const sigCenterX = marginX + 30;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(55, 60, 68);
  doc.text('Yours faithfully,', marginX, y);

  // Stamp & Signature images
  drawSignatureAndStampOnPdf(doc, {
    signature,
    stamp,
    lineCenterX: sigCenterX,
    lineY: sigLineY,
    lineWidth: 58,
    sigMaxW: 44,
    sigMaxH: 16,
    stampMaxSize: 28,
  });

  doc.setDrawColor(...theme.dark);
  doc.setLineWidth(0.35);
  doc.line(marginX, sigLineY, marginX + 60, sigLineY);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.8);
  doc.setTextColor(...theme.dark);
  doc.text(sanitizePdfText(signatoryName), marginX, sigLineY + 5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...theme.rgb);
  doc.text(sanitizePdfText(signatoryTitle), marginX, sigLineY + 9.2);

  // Stamp watermark on final page
  drawLetterWatermark(doc, logo, abbr, theme);

  // Clean Executive Footer across ALL pages
  const totalPages = doc.getNumberOfPages();
  const footerSummary = [
    business?.address || globalSettings?.address,
    business?.phone || globalSettings?.phone,
    business?.email || globalSettings?.email,
    business?.website,
  ]
    .filter(Boolean)
    .join('  |  ');

  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setDrawColor(210, 214, 220);
    doc.setLineWidth(0.3);
    doc.line(marginX, pageH - 16, pageW - marginX, pageH - 16);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(75, 80, 90);
    const ft = wrapLetterText(
      doc,
      footerSummary || `${bizName} — Official Business Letterhead`,
      usableW - 26
    )[0];
    if (ft) doc.text(ft, marginX, pageH - 10.5);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...theme.rgb);
    doc.text(`Page ${p} of ${totalPages}`, pageW - marginX, pageH - 10.5, { align: 'right' });
  }

  doc.save(opts.filename);
}
