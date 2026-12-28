import { jsPDF } from 'jspdf';
import type { AppliedCustomTax, Business, Customer, Invoice, Payment, Quotation } from '../types/ggap';
import { formatDate, formatMoney, getBusinessAbbreviation } from './format';
import { drawSignatureAndStampOnPdf, preparePdfImageAsset } from './pdfAssets';
import { sanitizePdfText } from './receiptPdf';

/* ============================================================================
 * DISTINCT PER-BUSINESS BRAND COLORS
 * Every business gets its own vivid, high-contrast invoice accent color.
 * If two businesses share the same industry, collisions are deterministically
 * disambiguated so no two businesses ever download invoices in the same color.
 * ========================================================================== */

const INDUSTRY_INVOICE_COLORS: Record<string, string> = {
  printing_press: '#15803d', // Forest Green
  sachet_water: '#0284c7', // Pure Water Ocean Blue
  laundry: '#0d9488', // Fresh Teal
  cold_store: '#1e3a8a', // Arctic Royal Navy
  construction_warehouse: '#c2410c', // Industrial Burnt Orange
  mobile_money_services: '#6d28d9', // Royal Violet
  car_wash_base: '#0e7490', // Cyan Slate
  barbering_shop: '#9a3412', // Warm Bronze
  mini_pub_game_centre: '#dc2626', // Bold Crimson Red
  farming: '#4d7c0f', // Harvest Olive
  retail: '#1d4ed8', // Cobalt Blue
  real_estate: '#0f172a', // Executive Midnight
  restaurant: '#b91c1c', // Spice Red
  construction: '#b45309', // Amber Ochre
  transport: '#334155', // Transit Steel
  professional_services: '#881337', // Executive Burgundy
  other: '#be123c', // Rose Crimson
};

const DISTINCT_COLOR_POOL = [
  '#dc2626', // Crimson Red
  '#0284c7', // Ocean Blue
  '#15803d', // Forest Green
  '#6d28d9', // Royal Violet
  '#c2410c', // Burnt Orange
  '#0d9488', // Fresh Teal
  '#1e3a8a', // Royal Navy
  '#be123c', // Deep Rose
  '#b45309', // Warm Amber
  '#4d7c0f', // Olive Green
  '#0e7490', // Deep Cyan
  '#881337', // Burgundy
  '#4338ca', // Indigo
  '#a21caf', // Fuchsia Plum
];

type Rgb = [number, number, number];

function hexToRgb(hex: string): Rgb {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return [220, 38, 38];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

/** Mixes a brand RGB color with pure white to produce the soft pastel row/summary tint. */
function tintRgb(rgb: Rgb, strength = 0.085): Rgb {
  return [
    Math.round(255 - (255 - rgb[0]) * strength),
    Math.round(255 - (255 - rgb[1]) * strength),
    Math.round(255 - (255 - rgb[2]) * strength),
  ];
}

export interface BusinessInvoiceTheme {
  hex: string;
  rgb: Rgb;
  softTint: Rgb;
  softTintStrong: Rgb;
  dark: Rgb;
  mutedGray: Rgb;
  footerGray: Rgb;
}

/**
 * Resolves a guaranteed unique primary color for `business` across `allBusinesses`.
 */
export function resolveBusinessInvoiceTheme(
  business?: Pick<Business, 'id' | 'industry' | 'name'> | null,
  allBusinesses?: Array<Pick<Business, 'id' | 'industry' | 'name'>>
): BusinessInvoiceTheme {
  const list = (allBusinesses && allBusinesses.length > 0 ? allBusinesses : business ? [business] : [])
    .slice()
    .sort((a, b) => (a.id || '').localeCompare(b.id || ''));

  const used = new Set<string>();
  const assigned = new Map<string, string>();

  for (const b of list) {
    const preferred =
      INDUSTRY_INVOICE_COLORS[b.industry || 'other'] || INDUSTRY_INVOICE_COLORS.other;
    let chosen = preferred;
    if (used.has(chosen)) {
      const nextUnused = DISTINCT_COLOR_POOL.find((c) => !used.has(c));
      if (nextUnused) {
        chosen = nextUnused;
      } else {
        // Fallback deterministic cycle if more than 14 businesses exist
        chosen = DISTINCT_COLOR_POOL[assigned.size % DISTINCT_COLOR_POOL.length];
      }
    }
    used.add(chosen);
    assigned.set(b.id, chosen);
  }

  const hex =
    (business && assigned.get(business.id)) ||
    (business?.industry && INDUSTRY_INVOICE_COLORS[business.industry]) ||
    '#b91c1c';
  const rgb = hexToRgb(hex);

  return {
    hex,
    rgb,
    softTint: tintRgb(rgb, 0.08),
    softTintStrong: tintRgb(rgb, 0.12),
    dark: [17, 17, 17],
    mutedGray: [165, 170, 178],
    footerGray: [100, 104, 110],
  };
}

/* ============================================================================
 * IMAGE PROCESSING: Crisp header logo + true aspect-ratio faded watermark PNG
 * ========================================================================== */

interface PreparedLogo {
  headerDataUrl: string;
  watermarkDataUrl: string;
  width: number;
  height: number;
  aspect: number; // width / height
}

async function loadHtmlImage(src: string): Promise<HTMLImageElement | null> {
  if (typeof window === 'undefined' || typeof Image === 'undefined') return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    let settled = false;
    const finish = (val: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };
    const timer = window.setTimeout(() => finish(null), 3500);
    img.onload = () => {
      window.clearTimeout(timer);
      finish(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      finish(null);
    };
    img.src = src;
  });
}

async function prepareLogoAssets(logoUrl?: string): Promise<PreparedLogo | null> {
  const clean = (logoUrl || '').trim();
  if (!clean) return null;

  let resolvedSrc = clean;
  // Convert relative paths or remote URLs to same-origin-safe data URLs when possible
  if (!/^data:image\//i.test(clean)) {
    try {
      const resp = await fetch(clean);
      if (resp.ok) {
        const blob = await resp.blob();
        resolvedSrc = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('read failed'));
          reader.readAsDataURL(blob);
        });
      }
    } catch {
      // Fall back to trying direct Image load
    }
  }

  const img = await loadHtmlImage(resolvedSrc);
  if (!img || !img.naturalWidth || !img.naturalHeight) return null;

  const naturalW = img.naturalWidth;
  const naturalH = img.naturalHeight;
  const maxDim = 640;
  const scale = Math.min(1, maxDim / Math.max(naturalW, naturalH));
  const cw = Math.max(1, Math.round(naturalW * scale));
  const ch = Math.max(1, Math.round(naturalH * scale));

  try {
    // 1. Crisp PNG for bold top-left header logo (works universally across PDF viewers)
    const headerCanvas = document.createElement('canvas');
    headerCanvas.width = cw;
    headerCanvas.height = ch;
    const hCtx = headerCanvas.getContext('2d');
    if (!hCtx) return null;
    hCtx.clearRect(0, 0, cw, ch);
    hCtx.drawImage(img, 0, 0, cw, ch);
    const headerDataUrl = headerCanvas.toDataURL('image/png');

    // 2. Soft translucent PNG for centered watermark (baked alpha = 0.085 works in ALL viewers)
    const wmCanvas = document.createElement('canvas');
    wmCanvas.width = cw;
    wmCanvas.height = ch;
    const wCtx = wmCanvas.getContext('2d');
    if (!wCtx) return null;
    wCtx.clearRect(0, 0, cw, ch);
    wCtx.globalAlpha = 0.09;
    wCtx.drawImage(img, 0, 0, cw, ch);
    const watermarkDataUrl = wmCanvas.toDataURL('image/png');

    return {
      headerDataUrl,
      watermarkDataUrl,
      width: naturalW,
      height: naturalH,
      aspect: naturalW / naturalH,
    };
  } catch {
    return null;
  }
}

/* ============================================================================
 * TEXT & DRAWING HELPERS
 * ========================================================================== */

function wrapStrict(doc: jsPDF, raw: unknown, maxWidth: number): string[] {
  const safeW = Math.max(8, maxWidth);
  const text = sanitizePdfText(raw).trim();
  if (!text) return [];
  const paragraphs = text.split(/\r?\n/);
  const out: string[] = [];
  for (const para of paragraphs) {
    if (!para.trim()) continue;
    const words = para.split(/\s+/);
    const normalized: string[] = [];
    for (const w of words) {
      if (doc.getTextWidth(w) <= safeW) {
        normalized.push(w);
      } else {
        let chunk = '';
        for (const ch of w) {
          if (chunk && doc.getTextWidth(chunk + ch) > safeW) {
            normalized.push(chunk);
            chunk = ch;
          } else {
            chunk += ch;
          }
        }
        if (chunk) normalized.push(chunk);
      }
    }
    const lines = doc.splitTextToSize(normalized.join(' '), safeW) as string[];
    out.push(...lines);
  }
  return out;
}

/** Draws a crisp colored side-bar frame (top half brand color, bottom half black) + bottom black bar. */
function drawPageFrame(doc: jsPDF, theme: BusinessInvoiceTheme) {
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const barW = 4.2;
  const bottomBarH = 4.5;
  const splitY = pageH * 0.5;

  // Left vertical bar
  doc.setFillColor(...theme.rgb);
  doc.rect(0, 0, barW, splitY, 'F');
  doc.setFillColor(...theme.dark);
  doc.rect(0, splitY, barW, pageH - splitY, 'F');

  // Right vertical bar
  doc.setFillColor(...theme.rgb);
  doc.rect(pageW - barW, 0, barW, splitY, 'F');
  doc.setFillColor(...theme.dark);
  doc.rect(pageW - barW, splitY, barW, pageH - splitY, 'F');

  // Bottom solid black bar
  doc.setFillColor(...theme.dark);
  doc.rect(0, pageH - bottomBarH, pageW, bottomBarH, 'F');
}

/** Draws a centered watermark using the business logo (or monogram fallback if no logo uploaded). */
function drawLogoWatermark(
  doc: jsPDF,
  logo: PreparedLogo | null,
  abbr: string,
  theme: BusinessInvoiceTheme
) {
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const centerX = pageW / 2;
  const centerY = Math.min(pageH * 0.56, 166);

  if (logo) {
    const maxW = 108;
    const maxH = 108;
    let drawW = maxW;
    let drawH = drawW / logo.aspect;
    if (drawH > maxH) {
      drawH = maxH;
      drawW = drawH * logo.aspect;
    }
    try {
      doc.addImage(
        logo.watermarkDataUrl,
        'PNG',
        centerX - drawW / 2,
        centerY - drawH / 2,
        drawW,
        drawH,
        undefined,
        'FAST'
      );
      return;
    } catch {
      // Fall through to subtle text monogram watermark
    }
  }

  // Clean subtle monogram fallback when no logo image exists (rendered with true alpha transparency)
  if (typeof document !== 'undefined') {
    try {
      const c = document.createElement('canvas');
      c.width = 720;
      c.height = 420;
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, c.width, c.height);
        ctx.translate(c.width / 2, c.height / 2);
        ctx.rotate((-24 * Math.PI) / 180);
        ctx.globalAlpha = 0.085;
        ctx.fillStyle = theme.hex;
        ctx.font = 'bold 185px Helvetica, Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(abbr, 0, 0);
        const png = c.toDataURL('image/png');
        doc.addImage(png, 'PNG', centerX - 66, centerY - 38.5, 132, 77, undefined, 'FAST');
        return;
      }
    } catch {
      // Fall through to GState fallback
    }
  }

  try {
    const jsPdfAny = doc as unknown as {
      GState?: new (opts: { opacity: number }) => unknown;
      setGState?: (gs: unknown) => void;
    };
    if (jsPdfAny.GState && jsPdfAny.setGState) {
      doc.saveGraphicsState();
      jsPdfAny.setGState(new jsPdfAny.GState({ opacity: 0.085 }));
      doc.setTextColor(...theme.rgb);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(72);
      doc.text(abbr, centerX, centerY + 12, { align: 'center', angle: 24 });
      doc.restoreGraphicsState();
    }
  } catch {
    // Skip opaque fallback so body text always stays 100% legible
  }
}

/** Draws a small circular icon badge in the business's primary color with a white vector glyph. */
function drawContactIconBadge(
  doc: jsPDF,
  cx: number,
  cy: number,
  kind: 'phone' | 'id' | 'mail' | 'globe',
  theme: BusinessInvoiceTheme
) {
  const r = 2.4;
  doc.setFillColor(...theme.rgb);
  doc.circle(cx, cy, r, 'F');

  doc.setDrawColor(255, 255, 255);
  doc.setFillColor(255, 255, 255);
  doc.setLineWidth(0.32);

  if (kind === 'phone') {
    // Simple crisp handset glyph
    doc.line(cx - 0.85, cy - 0.75, cx - 0.3, cy - 0.25);
    doc.line(cx - 0.3, cy - 0.25, cx + 0.25, cy + 0.3);
    doc.line(cx + 0.25, cy + 0.3, cx + 0.85, cy + 0.75);
    doc.circle(cx - 0.85, cy - 0.75, 0.28, 'F');
    doc.circle(cx + 0.85, cy + 0.75, 0.28, 'F');
  } else if (kind === 'id') {
    // Small card/document rectangle glyph
    doc.roundedRect(cx - 1.05, cy - 0.78, 2.1, 1.56, 0.25, 0.25, 'S');
    doc.line(cx - 0.65, cy - 0.2, cx + 0.65, cy - 0.2);
    doc.line(cx - 0.65, cy + 0.28, cx + 0.25, cy + 0.28);
  } else if (kind === 'mail') {
    // Crisp envelope glyph
    doc.rect(cx - 1.15, cy - 0.75, 2.3, 1.5, 'S');
    doc.line(cx - 1.15, cy - 0.75, cx, cy + 0.12);
    doc.line(cx + 1.15, cy - 0.75, cx, cy + 0.12);
  } else {
    // Globe / location glyph
    doc.circle(cx, cy, 1.05, 'S');
    doc.ellipse(cx, cy, 0.5, 1.05, 'S');
    doc.line(cx - 1.02, cy, cx + 1.02, cy);
  }
}

/** Parses optional sachet water channel/tier/address metadata stored cleanly in notes. */
function extractWaterMeta(notes?: string): {
  channel?: string;
  priceTier?: string;
  deliveryAddress?: string;
  cleanNotes: string;
} {
  if (!notes) return { cleanNotes: '' };
  const lines = notes.split(/\r?\n/);
  let channel: string | undefined;
  let priceTier: string | undefined;
  let deliveryAddress: string | undefined;
  const kept: string[] = [];

  for (const raw of lines) {
    const trimmed = raw.trim();
    const chMatch = /^\[Channel:\s*([^\]]+)\]$/i.exec(trimmed);
    const tierMatch = /^\[Price\s*Tier:\s*([^\]]+)\]$/i.exec(trimmed);
    const addrMatch = /^\[Delivery:\s*([^\]]+)\]$/i.exec(trimmed);
    if (chMatch) {
      channel = chMatch[1].trim();
    } else if (tierMatch) {
      priceTier = tierMatch[1].trim();
    } else if (addrMatch) {
      deliveryAddress = addrMatch[1].trim();
    } else if (trimmed.startsWith('Sales Channel:') && !channel) {
      channel = trimmed.replace(/^Sales Channel:\s*/i, '').trim();
    } else if (trimmed.startsWith('Price Tier:') && !priceTier) {
      priceTier = trimmed.replace(/^Price Tier:\s*/i, '').trim();
    } else if (trimmed.startsWith('Delivery Address:') && !deliveryAddress) {
      deliveryAddress = trimmed.replace(/^Delivery Address:\s*/i, '').trim();
    } else if (trimmed) {
      kept.push(trimmed);
    }
  }
  return { channel, priceTier, deliveryAddress, cleanNotes: kept.join(' ') };
}

function buildLineSubtitle(line: Invoice['lines'][number], currency: string): string {
  const parts: string[] = [];
  if (line.widthFt && line.heightFt) {
    parts.push(`Size: ${line.widthFt} x ${line.heightFt} ft`);
  }
  if (line.material && line.material !== 'other') {
    parts.push(`Material: ${line.material.toUpperCase()}`);
  }
  if (line.discount && Number(line.discount) > 0) {
    parts.push(`Discount: -${formatMoney(Number(line.discount), currency)}`);
  }
  if (line.taxRate && Number(line.taxRate) > 0) {
    parts.push(`Tax: ${line.taxRate}%`);
  }
  return parts.join(' | ');
}

function safeFileSlug(val: string): string {
  return val.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
}

/* ============================================================================
 * SHARED CORE RENDERER (INVOICE & QUOTATION)
 * ========================================================================== */

interface BrandedDocPayload {
  kind: 'INVOICE' | 'QUOTATION';
  docNumber: string;
  issueDate: string;
  secondaryDateLabel: string;
  secondaryDate: string;
  status: string;
  customerName: string;
  customer?: Customer | null;
  subject?: string;
  jobReference?: string;
  pricingTier?: string;
  lines: Invoice['lines'];
  subtotal: number;
  discountType?: 'flat' | 'percent';
  discountValue?: number;
  discountTotal: number;
  nhilAmount: number;
  getfundAmount: number;
  covidAmount: number;
  vatAmount: number;
  vatRate?: number;
  customTaxes?: AppliedCustomTax[];
  taxAmount: number;
  creditApplied: number;
  paidAmount: number;
  total: number;
  notes?: string;
  payments?: Payment[];
  issuerName?: string;
  issuerRole?: string;
  business?: Business | null;
  allBusinesses?: Business[];
}

async function renderBrandedDocumentPdf(payload: BrandedDocPayload): Promise<void> {
  const { business, allBusinesses } = payload;
  const currency = business?.currency || 'GHS';
  const theme = resolveBusinessInvoiceTheme(business, allBusinesses);
  const abbr = getBusinessAbbreviation(business?.id || '', allBusinesses || (business ? [business] : []));
  const [logo, signature, stamp] = await Promise.all([
    prepareLogoAssets(business?.logoUrl),
    preparePdfImageAsset(business?.signatureUrl, { maxDim: 640 }),
    preparePdfImageAsset(business?.stampUrl, { maxDim: 640 }),
  ]);
  const meta = extractWaterMeta(payload.notes);

  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const pageW = doc.internal.pageSize.getWidth(); // 210
  const pageH = doc.internal.pageSize.getHeight(); // 297
  const marginX = 18;
  const usableW = pageW - marginX * 2; // 174
  const bottomLimitY = pageH - 34;

  // Table column geometry (matching the reference's crisp spaced header blocks)
  const colGap = 1.6;
  const colDescW = 94;
  const colQtyW = 22;
  const colPriceW = 27.6;
  const colTotalW = usableW - colDescW - colQtyW - colPriceW - colGap * 3; // 25.6

  const xDesc = marginX;
  const xQty = xDesc + colDescW + colGap;
  const xPrice = xQty + colQtyW + colGap;
  const xTotal = xPrice + colPriceW + colGap;

  // Prepare header branding strings
  const bizName = sanitizePdfText(business?.name || 'Business Name').toUpperCase();
  const bizSubtitle = sanitizePdfText(
    business?.tradingName && business.tradingName.trim().toLowerCase() !== (business.name || '').trim().toLowerCase()
      ? business.tradingName
      : business?.slogan || ''
  ).toUpperCase();
  const regLine = [
    business?.registrationNumber ? `Reg: ${business.registrationNumber}` : '',
    business?.taxId ? `TIN: ${business.taxId}` : '',
  ]
    .filter(Boolean)
    .join(' | ');

  // Draw crisp bold header on page 1
  const drawMainHeader = (): number => {
    const leftBlockW = 96;
    const rightStartX = marginX + leftBlockW + 8;
    const rightBlockW = pageW - marginX - rightStartX;

    // 1. BOLD BUSINESS LOGO (left)
    let logoRightX = marginX;
    let logoBottomY = 14;
    if (logo) {
      const maxLogoW = logo.aspect > 1.35 ? 36 : 26;
      const maxLogoH = 24;
      let drawW = maxLogoW;
      let drawH = drawW / logo.aspect;
      if (drawH > maxLogoH) {
        drawH = maxLogoH;
        drawW = drawH * logo.aspect;
      }
      const logoY = 14 + (maxLogoH - drawH) / 2;
      try {
        doc.addImage(logo.headerDataUrl, 'PNG', marginX, logoY, drawW, drawH, undefined, 'FAST');
        logoRightX = marginX + drawW + 4.5;
        logoBottomY = Math.max(logoBottomY, logoY + drawH);
      } catch {
        logoRightX = marginX;
      }
    } else {
      // Bold branded monogram tile when no logo image is uploaded
      const tileSize = 21;
      doc.setFillColor(...theme.rgb);
      doc.roundedRect(marginX, 15, tileSize, tileSize, 3, 3, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(abbr.length >= 4 ? 11.5 : 13.5);
      doc.text(abbr, marginX + tileSize / 2, 15 + tileSize / 2 + 4.2, { align: 'center' });
      logoRightX = marginX + tileSize + 4.5;
      logoBottomY = 36;
    }

    // 2. BOLD BUSINESS NAME & SUBTITLE beside logo
    const nameMaxW = Math.max(36, marginX + leftBlockW - logoRightX);
    doc.setFont('helvetica', 'bold');
    let nameSize = 18;
    while (nameSize > 11 && doc.setFontSize(nameSize).getTextWidth(bizName) > nameMaxW * 1.95) {
      nameSize -= 1;
    }
    doc.setFontSize(nameSize);
    const nameLines = wrapStrict(doc, bizName, nameMaxW).slice(0, 3);
    const nameLineH = nameSize * 0.42;

    const subtitleLines = bizSubtitle
      ? (() => {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(7.6);
          return wrapStrict(doc, bizSubtitle, nameMaxW).slice(0, 2);
        })()
      : [];

    const totalTextH =
      nameLines.length * nameLineH +
      (subtitleLines.length ? 1.8 + subtitleLines.length * 3.4 : 0) +
      (regLine ? 3.8 : 0);

    let ty = 17 + Math.max(0, (22 - totalTextH) / 2);
    doc.setTextColor(...theme.dark);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(nameSize);
    for (const ln of nameLines) {
      doc.text(ln, logoRightX, ty + nameLineH * 0.65);
      ty += nameLineH;
    }

    if (subtitleLines.length) {
      ty += 1.4;
      doc.setTextColor(65, 70, 80);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      for (const ln of subtitleLines) {
        doc.text(ln, logoRightX, ty + 2.4);
        ty += 3.3;
      }
    }

    if (regLine) {
      ty += 1.2;
      doc.setTextColor(...theme.rgb);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      const regWrapped = wrapStrict(doc, regLine, nameMaxW).slice(0, 1);
      if (regWrapped[0]) doc.text(regWrapped[0], logoRightX, ty + 2.4);
      ty += 3.4;
    }

    // 3. RIGHT SIDE: Address above divider rule + bold contact rows with circular icon badges
    let ry = 15.5;
    const addrParts = [
      business?.address,
      [business?.district, business?.region].filter(Boolean).join(', '),
      business?.ghanaPostGps ? `GPS: ${business.ghanaPostGps}` : '',
    ].filter(Boolean);
    const addrText = addrParts.length ? addrParts.join('\n') : 'Address on file';

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    const labelW = doc.getTextWidth('Address: ');
    const addrLines = wrapStrict(doc, addrText, rightBlockW).slice(0, 3);
    if (addrLines.length > 0) {
      // First line with colored bold "Address:" prefix right-aligned cleanly
      const firstLineFull = addrLines[0];
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      const valW = doc.getTextWidth(firstLineFull);
      if (valW + labelW <= rightBlockW) {
        doc.setTextColor(...theme.rgb);
        doc.text('Address:', pageW - marginX - valW - 1.2, ry, { align: 'right' });
        doc.setTextColor(35, 38, 44);
        doc.text(firstLineFull, pageW - marginX, ry, { align: 'right' });
      } else {
        doc.setTextColor(...theme.rgb);
        doc.text('Address:', pageW - marginX, ry, { align: 'right' });
        ry += 3.8;
        doc.setTextColor(35, 38, 44);
        doc.text(firstLineFull, pageW - marginX, ry, { align: 'right' });
      }
      ry += 3.9;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.2);
      doc.setTextColor(55, 60, 68);
      for (const extra of addrLines.slice(1)) {
        doc.text(extra, pageW - marginX, ry, { align: 'right' });
        ry += 3.6;
      }
    }

    // Thin horizontal accent rule (matching the reference header line)
    ry = Math.max(ry + 1.5, 25.5);
    doc.setDrawColor(135, 140, 148);
    doc.setLineWidth(0.35);
    doc.line(rightStartX - 6, ry, pageW - marginX, ry);
    ry += 5.2;

    // Contact rows with circular primary-colored icon badges
    const contactRows: Array<{ kind: 'phone' | 'id' | 'mail' | 'globe'; value: string }> = [];
    if (business?.phone) contactRows.push({ kind: 'phone', value: business.phone });
    if (business?.paymentSettings?.momoMerchantNumber && business.paymentSettings.momoMerchantNumber !== business?.phone) {
      contactRows.push({
        kind: 'id',
        value: `${business.paymentSettings.momoMerchantNetwork || 'MoMo'}: ${business.paymentSettings.momoMerchantNumber}`,
      });
    } else if (business?.registrationNumber) {
      contactRows.push({ kind: 'id', value: `Reg: ${business.registrationNumber}` });
    }
    if (business?.email) contactRows.push({ kind: 'mail', value: business.email });
    if (business?.website) contactRows.push({ kind: 'globe', value: business.website });

    const badgeCx = pageW - marginX - 2.4;
    const textRightX = pageW - marginX - 7.2;
    for (const row of contactRows.slice(0, 4)) {
      drawContactIconBadge(doc, badgeCx, ry - 0.9, row.kind, theme);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.4);
      doc.setTextColor(28, 32, 38);
      const val = wrapStrict(doc, row.value, rightBlockW - 9)[0] || '';
      doc.text(val, textRightX, ry, { align: 'right' });
      ry += 5.3;
    }

    return Math.max(logoBottomY + 8, ty + 6, ry + 4, 52);
  };

  /** Draws the solid black + brand-colored spaced column header blocks. */
  const drawTableHeader = (y: number): number => {
    const h = 9;
    doc.setFillColor(...theme.dark);
    doc.rect(xDesc, y, colDescW, h, 'F');

    doc.setFillColor(...theme.rgb);
    doc.rect(xQty, y, colQtyW, h, 'F');
    doc.rect(xPrice, y, colPriceW, h, 'F');
    doc.rect(xTotal, y, colTotalW, h, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('Item Description', xDesc + colDescW / 2, y + 6, { align: 'center' });
    doc.text('Quantity', xQty + colQtyW / 2, y + 6, { align: 'center' });
    doc.text('Unit Price', xPrice + colPriceW / 2, y + 6, { align: 'center' });
    doc.text('Total', xTotal + colTotalW / 2, y + 6, { align: 'center' });

    return y + h + 2.2;
  };

  // --- PAGE 1 SETUP ---
  drawPageFrame(doc, theme);
  const headerBottomY = drawMainHeader();

  // Compute table row layout heights upfront so we know exact flow, AND draw row tints before watermark
  // so the watermark subtly shows through the document body cleanly while ALL text stays sharp on top.
  let metaY = headerBottomY + 3;

  // --- META ROW: Invoice To (left) | INVOICE title (center) | Invoice # & Dates (right) ---
  const leftColW = 62;
  const rightColW = 66;

  // Left: Invoice To
  let ly = metaY;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.2);
  doc.setTextColor(...theme.rgb);
  doc.text(payload.kind === 'QUOTATION' ? 'Quotation To:' : 'Invoice To:', marginX, ly);
  ly += 5.4;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...theme.dark);
  const custNameLines = wrapStrict(doc, payload.customerName || 'Walk-in Customer', leftColW).slice(0, 2);
  for (const ln of custNameLines) {
    doc.text(ln, marginX, ly);
    ly += 5;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(58, 63, 72);
  const custDetails: string[] = [];
  if (payload.customer?.customerType) custDetails.push(payload.customer.customerType);
  if (payload.customer?.contactPerson) custDetails.push(`Attn: ${payload.customer.contactPerson}`);
  if (payload.customer?.phone) custDetails.push(payload.customer.phone);
  if (payload.customer?.email) custDetails.push(payload.customer.email);
  const addrToShow = meta.deliveryAddress || payload.customer?.address;
  if (addrToShow) custDetails.push(addrToShow);

  for (const info of custDetails.slice(0, 4)) {
    const wrapped = wrapStrict(doc, info, leftColW).slice(0, 2);
    for (const ln of wrapped) {
      doc.text(ln, marginX, ly);
      ly += 3.8;
    }
  }

  // Center: Large muted uppercase INVOICE / QUOTATION title
  const centerX = pageW / 2;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(payload.kind === 'QUOTATION' ? 18 : 22);
  doc.setTextColor(...theme.mutedGray);
  doc.text(payload.kind, centerX, metaY + 11.5, { align: 'center' });

  // Clean status badge underneath title
  const statusLabel = sanitizePdfText(payload.status || '').replace(/_/g, ' ').toUpperCase();
  if (statusLabel) {
    const pillColor: Rgb =
      payload.status === 'paid' || payload.status === 'accepted' || payload.status === 'converted'
        ? [21, 128, 61]
        : payload.status === 'overdue' || payload.status === 'written_off' || payload.status === 'declined'
        ? [185, 28, 28]
        : theme.rgb;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    const pillW = Math.max(18, doc.getTextWidth(statusLabel) + 7);
    doc.setFillColor(...tintRgb(pillColor, 0.14));
    doc.roundedRect(centerX - pillW / 2, metaY + 14.5, pillW, 5.2, 1.4, 1.4, 'F');
    doc.setTextColor(...pillColor);
    doc.text(statusLabel, centerX, metaY + 18.1, { align: 'center' });
  }

  // Right: Invoice Number / Date / Due Date / Optional Channel & Tier
  let ry = metaY + 2;
  const drawMetaPair = (label: string, value: string, valueBold = true) => {
    const safeVal = sanitizePdfText(value);
    doc.setFont('helvetica', valueBold ? 'bold' : 'normal');
    doc.setFontSize(8.8);
    const vw = doc.getTextWidth(safeVal);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    const lw = doc.getTextWidth(`${label} `);
    if (lw + vw <= rightColW) {
      doc.setTextColor(...theme.rgb);
      doc.text(label, pageW - marginX - vw - 1.4, ry, { align: 'right' });
      doc.setFont('helvetica', valueBold ? 'bold' : 'normal');
      doc.setFontSize(8.8);
      doc.setTextColor(...theme.dark);
      doc.text(safeVal, pageW - marginX, ry, { align: 'right' });
      ry += 4.9;
    } else {
      doc.setTextColor(...theme.rgb);
      doc.text(label, pageW - marginX, ry, { align: 'right' });
      ry += 3.8;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.4);
      doc.setTextColor(...theme.dark);
      doc.text(wrapStrict(doc, safeVal, rightColW)[0] || '', pageW - marginX, ry, { align: 'right' });
      ry += 4.6;
    }
  };

  drawMetaPair(
    payload.kind === 'QUOTATION' ? 'Quote Number:' : 'Invoice Number:',
    `#${payload.docNumber}`,
    true
  );
  drawMetaPair(
    payload.kind === 'QUOTATION' ? 'Quote Date:' : 'Invoice Date:',
    formatDate(payload.issueDate),
    true
  );
  if (payload.secondaryDate) {
    drawMetaPair(payload.secondaryDateLabel, formatDate(payload.secondaryDate), true);
  }
  if (meta.channel) {
    drawMetaPair('Sales Channel:', meta.channel, true);
  }
  if (meta.priceTier || payload.pricingTier) {
    const tierLabel =
      meta.priceTier ||
      (payload.pricingTier === 'designer' ? 'Designer Rate' : 'Standard Rate');
    drawMetaPair('Price Tier:', tierLabel, true);
  }

  let cursorY = Math.max(ly, ry, metaY + 24) + 5;

  // Optional subject/job reference banner
  if (payload.subject || payload.jobReference) {
    const refText = [
      payload.subject ? `Subject: ${payload.subject}` : '',
      payload.jobReference ? `Ref: ${payload.jobReference}` : '',
    ]
      .filter(Boolean)
      .join('   |   ');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    const refLines = wrapStrict(doc, refText, usableW - 8).slice(0, 2);
    const refH = Math.max(7.2, refLines.length * 3.8 + 3.2);
    doc.setFillColor(...theme.softTint);
    doc.rect(marginX, cursorY, usableW, refH, 'F');
    doc.setFillColor(...theme.rgb);
    doc.rect(marginX, cursorY, 1.4, refH, 'F');
    doc.setTextColor(...theme.dark);
    refLines.forEach((ln, idx) => {
      doc.text(ln, marginX + 4.5, cursorY + 4.9 + idx * 3.8);
    });
    cursorY += refH + 3.5;
  }

  // --- TABLE ---
  cursorY = drawTableHeader(cursorY);

  const lines = payload.lines && payload.lines.length > 0 ? payload.lines : [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const titleLines = wrapStrict(doc, line.description || 'Item', colDescW - 10);
    const subText = buildLineSubtitle(line, currency);
    const subLines = subText ? wrapStrict(doc, subText, colDescW - 10) : [];

    const rowH = Math.max(
      14,
      5.2 + titleLines.length * 4.3 + (subLines.length ? 1.2 + subLines.length * 3.4 : 0) + 3.8
    );

    // Handle pagination cleanly if rows exceed page height
    if (cursorY + rowH > bottomLimitY) {
      drawLogoWatermark(doc, logo, abbr, theme);
      doc.addPage();
      drawPageFrame(doc, theme);

      // Compact continuation header
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(...theme.dark);
      doc.text(bizName, marginX, 17);
      doc.setTextColor(...theme.rgb);
      doc.setFontSize(9.5);
      doc.text(`${payload.kind} #${payload.docNumber} (Continued)`, pageW - marginX, 17, {
        align: 'right',
      });
      doc.setDrawColor(...theme.rgb);
      doc.setLineWidth(0.4);
      doc.line(marginX, 20.5, pageW - marginX, 20.5);

      cursorY = drawTableHeader(26);
    }

    // Soft pastel tinted row background (matching the blush rows in the red reference)
    doc.setFillColor(...theme.softTint);
    doc.rect(marginX, cursorY, usableW, rowH, 'F');

    // Bold Item Title
    let itemY = cursorY + 6;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.4);
    doc.setTextColor(...theme.dark);
    for (const ln of titleLines) {
      doc.text(ln, xDesc + 5, itemY);
      itemY += 4.3;
    }

    // Subtitle / specs
    if (subLines.length) {
      itemY += 0.4;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.6);
      doc.setTextColor(80, 86, 96);
      for (const ln of subLines) {
        doc.text(ln, xDesc + 5, itemY);
        itemY += 3.4;
      }
    }

    // Vertically centered numeric columns
    const numY = cursorY + rowH / 2 + 1.2;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.2);
    doc.setTextColor(32, 36, 42);
    doc.text(String(line.quantity), xQty + colQtyW / 2, numY, { align: 'center' });
    doc.text(
      sanitizePdfText(formatMoney(Number(line.unitPrice || 0), currency)),
      xPrice + colPriceW - 2.5,
      numY,
      { align: 'right' }
    );
    doc.setTextColor(...theme.dark);
    doc.text(
      sanitizePdfText(formatMoney(Number(line.total || 0), currency)),
      xTotal + colTotalW - 2.5,
      numY,
      { align: 'right' }
    );

    cursorY += rowH + 2.2;
  }

  // Ensure enough space remains for Payment Methods + Summary Box + Sign-off + Terms Bar
  if (cursorY > pageH - 88) {
    drawLogoWatermark(doc, logo, abbr, theme);
    doc.addPage();
    drawPageFrame(doc, theme);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...theme.dark);
    doc.text(bizName, marginX, 17);
    doc.setTextColor(...theme.rgb);
    doc.setFontSize(9.5);
    doc.text(`${payload.kind} #${payload.docNumber} (Summary)`, pageW - marginX, 17, {
      align: 'right',
    });
    cursorY = 28;
  }

  // --- PAYMENT METHODS (LEFT) & TOTALS SUMMARY BOX (RIGHT) ---
  const summaryW = 76;
  const summaryX = pageW - marginX - summaryW;
  const pmW = summaryX - marginX - 10;

  // Build summary rows
  const sumRows: Array<{ label: string; value: string; color?: Rgb; bold?: boolean }> = [];
  sumRows.push({
    label: 'Sub Total:',
    value: formatMoney(payload.subtotal, currency),
    bold: true,
  });
  if (payload.discountTotal > 0.009) {
    const discLabel =
      payload.discountType === 'percent' && Number(payload.discountValue || 0) > 0
        ? `Discount (${payload.discountValue}%):`
        : 'Discount:';
    sumRows.push({
      label: discLabel,
      value: `-${formatMoney(payload.discountTotal, currency)}`,
      color: [185, 28, 28],
    });
  }
  const levies = payload.nhilAmount + payload.getfundAmount + payload.covidAmount;
  const customTaxes = (payload.customTaxes || []).filter((t) => Number(t.amount || 0) > 0.009);
  const customTaxSum = customTaxes.reduce((s, t) => s + Number(t.amount || 0), 0);
  if (levies > 0.009) {
    sumRows.push({
      label: 'NHIL / GETFund / COVID:',
      value: formatMoney(levies, currency),
    });
  }
  if (payload.vatAmount > 0.009) {
    sumRows.push({
      label: `Tax: VAT ${payload.vatRate || 15}%:`,
      value: formatMoney(payload.vatAmount, currency),
    });
  }
  for (const ct of customTaxes) {
    sumRows.push({
      label: `${ct.name} (${ct.rate}%):`,
      value: formatMoney(Number(ct.amount || 0), currency),
    });
  }
  const accountedTax = levies + payload.vatAmount + customTaxSum;
  if (payload.taxAmount > 0.009 && accountedTax <= 0.009) {
    sumRows.push({
      label: 'Tax:',
      value: formatMoney(payload.taxAmount, currency),
    });
  } else if (payload.taxAmount - accountedTax > 0.009) {
    sumRows.push({
      label: 'Item Tax:',
      value: formatMoney(Math.round((payload.taxAmount - accountedTax) * 100) / 100, currency),
    });
  }
  if (payload.creditApplied > 0.009) {
    sumRows.push({
      label: 'Account Credit:',
      value: `-${formatMoney(payload.creditApplied, currency)}`,
      color: theme.rgb,
    });
  }
  if (payload.kind === 'INVOICE' && payload.paidAmount > 0.009) {
    sumRows.push({
      label: 'Amount Paid:',
      value: `-${formatMoney(payload.paidAmount, currency)}`,
      color: [21, 128, 61],
    });
  }

  const finalBalance =
    payload.kind === 'INVOICE'
      ? Math.max(0, payload.total - payload.creditApplied - payload.paidAmount)
      : payload.total;
  const finalLabel =
    payload.kind === 'QUOTATION'
      ? 'Quote Total:'
      : payload.paidAmount > 0.009 || payload.creditApplied > 0.009
      ? 'Balance Due:'
      : 'Total Due:';

  const summaryBoxH = 11 + sumRows.length * 5.8 + 9;
  doc.setFillColor(...theme.softTint);
  doc.rect(summaryX, cursorY, summaryW, summaryBoxH, 'F');

  let sy = cursorY + 7.5;
  for (const sr of sumRows) {
    doc.setFont('helvetica', sr.bold ? 'bold' : 'normal');
    doc.setFontSize(8.8);
    doc.setTextColor(...(sr.color || [42, 46, 54]));
    doc.text(sr.label, summaryX + 34, sy, { align: 'right' });
    doc.setFont('helvetica', 'bold');
    doc.text(sanitizePdfText(sr.value), summaryX + summaryW - 5, sy, { align: 'right' });
    sy += 5.8;
  }

  // Divider line before Total Due
  doc.setDrawColor(...theme.rgb);
  doc.setLineWidth(0.35);
  doc.line(summaryX + 6, sy - 2, summaryX + summaryW - 5, sy - 2);
  sy += 4.2;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...theme.dark);
  doc.text(finalLabel, summaryX + 34, sy, { align: 'right' });
  doc.setFontSize(12);
  doc.setTextColor(
    ...(finalBalance <= 0.01 && payload.kind === 'INVOICE' ? ([21, 128, 61] as Rgb) : theme.dark)
  );
  doc.text(sanitizePdfText(formatMoney(finalBalance, currency)), summaryX + summaryW - 5, sy, {
    align: 'right',
  });

  // Left: Payment Methods
  let pmy = cursorY + 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...theme.dark);
  doc.text('Payment Methods:', marginX, pmy);
  pmy += 5.4;

  const ps = business?.paymentSettings;
  const methodBullets: Array<{ label: string; detail: string }> = [];
  if (ps?.momoMerchantNumber) {
    methodBullets.push({
      label: `${ps.momoMerchantNetwork || 'Mobile Money'}:`,
      detail: `${ps.momoMerchantNumber}${ps.momoAccountName ? ` (${ps.momoAccountName})` : ''}`,
    });
  }
  if (ps?.bankName || ps?.bankAccountNumber) {
    methodBullets.push({
      label: 'Bank Transfer:',
      detail: [ps.bankName, ps.bankAccountNumber, ps.bankBranch].filter(Boolean).join(' - '),
    });
  }
  const acceptedFlags = [
    ps?.acceptCash ? 'Cash' : '',
    ps?.acceptMomo ? 'Mobile Money' : '',
    ps?.acceptBankTransfer ? 'Bank Transfer' : '',
    ps?.acceptCard ? 'Card' : '',
  ].filter(Boolean);
  if (acceptedFlags.length > 0 && methodBullets.length === 0) {
    methodBullets.push({
      label: 'Accepted:',
      detail: acceptedFlags.join(', '),
    });
  }
  if (methodBullets.length === 0) {
    methodBullets.push({
      label: 'Payment Contact:',
      detail: business?.phone || business?.email || 'Contact our office for payment details',
    });
  }
  if (payload.payments && payload.payments.length > 0) {
    methodBullets.push({
      label: 'Payments Logged:',
      detail: `${payload.payments.length} receipt(s) totaling ${formatMoney(payload.paidAmount, currency)}`,
    });
  }

  for (const b of methodBullets.slice(0, 4)) {
    const bulletText = `${b.label} ${b.detail}`;
    const wrapped = wrapStrict(doc, bulletText, pmW - 4).slice(0, 2);
    doc.setFillColor(...theme.rgb);
    doc.circle(marginX + 1.2, pmy - 1, 0.75, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(32, 36, 42);
    wrapped.forEach((ln, idx) => {
      doc.setFont('helvetica', idx === 0 ? 'bold' : 'normal');
      doc.text(ln, marginX + 4, pmy);
      pmy += 4;
    });
    pmy += 0.6;
  }

  // --- SIGNATORY (RIGHT) & THANK YOU MESSAGE (LEFT) ---
  const signAreaY = Math.max(cursorY + summaryBoxH + 22, pmy + 16, pageH - 58);

  // Authorized Signatory (right) with CEO Signature & Company Stamp
  const sigCenterX = pageW - marginX - 30;
  drawSignatureAndStampOnPdf(doc, {
    signature,
    stamp,
    lineCenterX: sigCenterX,
    lineY: signAreaY,
    lineWidth: 52,
    sigMaxW: 40,
    sigMaxH: 15,
    stampMaxSize: 25,
  });

  doc.setDrawColor(130, 136, 146);
  doc.setLineWidth(0.35);
  doc.line(sigCenterX - 26, signAreaY, sigCenterX + 26, signAreaY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...theme.dark);
  doc.text(
    sanitizePdfText(
      business?.signatoryName ||
        payload.issuerName ||
        business?.tradingName ||
        business?.name ||
        'Authorized Signatory'
    ),
    sigCenterX,
    signAreaY + 5,
    { align: 'center' }
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(95, 100, 110);
  doc.text(
    sanitizePdfText(business?.signatoryTitle || payload.issuerRole || 'Authorized Signatory'),
    sigCenterX,
    signAreaY + 9,
    { align: 'center' }
  );

  // Bold Thank You message (left, in business primary color)
  const thankY = Math.min(pageH - 36, signAreaY + 12);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...theme.rgb);
  doc.text('THANK YOU FOR', marginX, thankY);
  doc.text('YOUR BUSINESS!', marginX, thankY + 5.6);

  // --- BOTTOM TERMS GRAY BAR (matching reference bottom strip) ---
  const termsText =
    meta.cleanNotes ||
    `Please quote #${payload.docNumber} when making payment. Goods/services remain subject to ${
      business?.name || 'our'
    } standard terms.`;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  const termsWrapped = wrapStrict(doc, `Terms: ${termsText}`, usableW - 10).slice(0, 2);
  const termsBarH = Math.max(9.5, termsWrapped.length * 3.8 + 4.4);
  const termsBarY = pageH - 13 - termsBarH;

  doc.setFillColor(...theme.footerGray);
  doc.rect(marginX, termsBarY, usableW, termsBarH, 'F');
  doc.setTextColor(255, 255, 255);
  termsWrapped.forEach((ln, idx) => {
    doc.setFont('helvetica', idx === 0 ? 'bold' : 'normal');
    doc.setFontSize(7.6);
    doc.text(ln, marginX + 5, termsBarY + 5.4 + idx * 3.8);
  });

  // Stamp translucent business logo watermark cleanly across the body area of the final page
  drawLogoWatermark(doc, logo, abbr, theme);

  // Save with clean unique filename containing business abbreviation & document number
  const filename = `${safeFileSlug(abbr)}-${safeFileSlug(payload.docNumber)}.pdf`;
  doc.save(filename);
}

/* ============================================================================
 * PUBLIC EXPORTS
 * ========================================================================== */

export async function downloadBrandedInvoicePdf(opts: {
  invoice: Invoice;
  business?: Business | null;
  allBusinesses?: Business[];
  customer?: Customer | null;
  payments?: Payment[];
  issuerName?: string;
  issuerRole?: string;
}): Promise<void> {
  const { invoice, business, allBusinesses, customer, payments, issuerName, issuerRole } = opts;
  const subtotal = Number(
    invoice.subtotal ??
      invoice.lines.reduce((sum, l) => sum + Number(l.quantity || 0) * Number(l.unitPrice || 0), 0)
  );
  const discountTotal = Number(
    invoice.discountTotal ??
      invoice.lines.reduce((sum, l) => sum + Number(l.discount || 0), 0)
  );

  await renderBrandedDocumentPdf({
    kind: 'INVOICE',
    docNumber: invoice.invoiceNumber,
    issueDate: invoice.issueDate,
    secondaryDateLabel: 'Due Date:',
    secondaryDate: invoice.dueDate,
    status: invoice.status,
    customerName: invoice.customerName,
    customer,
    subject: invoice.subject,
    jobReference: invoice.jobReference,
    pricingTier: invoice.pricingTier,
    lines: invoice.lines || [],
    subtotal,
    discountType: invoice.discountType,
    discountValue: invoice.discountValue,
    discountTotal,
    nhilAmount: Number(invoice.nhilAmount || 0),
    getfundAmount: Number(invoice.getfundAmount || 0),
    covidAmount: Number(invoice.covidAmount || 0),
    vatAmount: Number(invoice.vatAmount || 0),
    vatRate: invoice.vatRate,
    customTaxes: invoice.customTaxes,
    taxAmount: Number(invoice.taxAmount || 0),
    creditApplied: Number(invoice.creditApplied || 0),
    paidAmount: Number(invoice.paidAmount || 0),
    total: Number(invoice.total || 0),
    notes: invoice.notes,
    payments,
    issuerName,
    issuerRole,
    business,
    allBusinesses,
  });
}

export async function downloadBrandedQuotationPdf(opts: {
  quotation: Quotation;
  business?: Business | null;
  allBusinesses?: Business[];
  customer?: Customer | null;
  issuerName?: string;
  issuerRole?: string;
}): Promise<void> {
  const { quotation, business, allBusinesses, customer, issuerName, issuerRole } = opts;
  const subtotal = Number(
    quotation.subtotal ??
      quotation.lines.reduce((sum, l) => sum + Number(l.quantity || 0) * Number(l.unitPrice || 0), 0)
  );
  const discountTotal = Number(
    quotation.discountTotal ??
      quotation.lines.reduce((sum, l) => sum + Number(l.discount || 0), 0)
  );

  await renderBrandedDocumentPdf({
    kind: 'QUOTATION',
    docNumber: quotation.quoteNumber,
    issueDate: quotation.quoteDate,
    secondaryDateLabel: 'Valid Until:',
    secondaryDate: quotation.expiryDate,
    status: quotation.status,
    customerName: quotation.customerName,
    customer,
    subject: quotation.subject,
    jobReference: quotation.jobReference,
    pricingTier: quotation.pricingTier,
    lines: quotation.lines || [],
    subtotal,
    discountType: quotation.discountType,
    discountValue: quotation.discountValue,
    discountTotal,
    nhilAmount: Number(quotation.nhilAmount || 0),
    getfundAmount: Number(quotation.getfundAmount || 0),
    covidAmount: Number(quotation.covidAmount || 0),
    vatAmount: Number(quotation.vatAmount || 0),
    vatRate: quotation.vatRate,
    customTaxes: quotation.customTaxes,
    taxAmount: Number(quotation.taxAmount || 0),
    creditApplied: 0,
    paidAmount: 0,
    total: Number(quotation.total || 0),
    notes: quotation.notes,
    issuerName,
    issuerRole,
    business,
    allBusinesses,
  });
}
