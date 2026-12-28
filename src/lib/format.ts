import type { AppliedCustomTax, BusinessTaxSettings, IndustryKey, UserRoleCode } from '../types/ggap';

export const INDUSTRY_LABELS: Record<IndustryKey, string> = {
  printing_press: 'Printing Press',
  car_wash_base: 'Car Wash Base',
  laundry: 'Laundry Service',
  barbering_shop: 'Barbering Shop',
  mini_pub_game_centre: 'Mini Pub & Game Centre',
  mobile_money_services: 'Mobile Money Services',
  farming: 'Farming',
  retail: 'Retail',
  real_estate: 'Real Estate',
  restaurant: 'Restaurant',
  construction: 'Construction',
  cold_store: 'Cold Store',
  construction_warehouse: 'Building Construction Warehouse',
  sachet_water: 'Sachet Water Production & Distribution',
  transport: 'Transport',
  professional_services: 'Professional Services',
  other: 'Other',
};

export const ROLE_LABELS: Record<UserRoleCode, string> = {
  ceo: 'CEO / Administrator',
  business_manager: 'Business Manager',
  branch_manager: 'Branch Manager',
  hr_manager: 'HR Manager',
  accountant: 'Accountant',
  account_officer: 'Account Officer',
  sales_officer: 'Sales Officer',
  cashier: 'Cashier / Teller',
  supervisor: 'Supervisor',
  staff: 'Staff',
};

export function formatMoney(amount: number, currency = 'GHS'): string {
  const num = Number.isFinite(amount) ? amount : 0;
  return `${currency} ${num.toLocaleString('en-GH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GH', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-GH', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function whatsappUrl(phone: string | undefined, text: string): string | null {
  if (!phone) return null;
  let digits = phone.replace(/\D/g, '');
  if (digits.startsWith('0')) digits = `233${digits.slice(1)}`;
  if (digits.length < 9) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

export function safeExternalUrl(url?: string | null): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed) && !/^https?:/i.test(trimmed)) {
    return null;
  }
  try {
    const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(withScheme);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function exportCsv(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escape = (v: string | number) => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) {
      s = `'${s}`;
    }
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function computePayeClient(taxableIncome: number): number {
  let remaining = Math.max(0, taxableIncome);
  let tax = 0;
  const bands: [number, number][] = [
    [490, 0],
    [110, 0.05],
    [130, 0.1],
    [3166.67, 0.175],
    [16000, 0.25],
    [30520, 0.3],
  ];
  for (const [limit, rate] of bands) {
    if (remaining <= 0) break;
    const slice = Math.min(remaining, limit);
    tax += slice * rate;
    remaining -= slice;
  }
  if (remaining > 0) tax += remaining * 0.35;
  return Math.round(tax * 100) / 100;
}

export interface ComputedGraLevies {
  leviesApplied: boolean;
  vatApplied: boolean;
  nhilRate: number;
  getfundRate: number;
  covidRate: number;
  vatRate: number;
  nhilAmount: number;
  getfundAmount: number;
  covidAmount: number;
  leviesTotal: number;
  vatAmount: number;
  customTaxes: AppliedCustomTax[];
  customTaxTotal: number;
  totalGraTax: number;
}

export function computeGraLevies(
  taxableBase: number,
  taxSettings?: BusinessTaxSettings | null,
  options?: { selectedCustomTaxIds?: string[] | null; applyTaxes?: boolean }
): ComputedGraLevies {
  if (options?.applyTaxes === false) {
    return {
      leviesApplied: false,
      vatApplied: false,
      nhilRate: 0,
      getfundRate: 0,
      covidRate: 0,
      vatRate: 0,
      nhilAmount: 0,
      getfundAmount: 0,
      covidAmount: 0,
      leviesTotal: 0,
      vatAmount: 0,
      customTaxes: [],
      customTaxTotal: 0,
      totalGraTax: 0,
    };
  }
  const base = Math.max(0, Math.round(Number(taxableBase || 0) * 100) / 100);
  const leviesApplied = Boolean(taxSettings?.leviesEnabled);
  const vatApplied = Boolean(taxSettings?.vatEnabled);
  const nhilRate = leviesApplied ? Math.max(0, Number(taxSettings?.nhilRate ?? 2.5)) : 0;
  const getfundRate = leviesApplied ? Math.max(0, Number(taxSettings?.getfundRate ?? 2.5)) : 0;
  const covidRate = leviesApplied ? Math.max(0, Number(taxSettings?.covidRate ?? 1.0)) : 0;
  const vatRate = vatApplied ? Math.max(0, Number(taxSettings?.vatRate ?? 15.0)) : 0;

  const nhilAmount = leviesApplied ? Math.round(base * (nhilRate / 100) * 100) / 100 : 0;
  const getfundAmount = leviesApplied ? Math.round(base * (getfundRate / 100) * 100) / 100 : 0;
  const covidAmount = leviesApplied ? Math.round(base * (covidRate / 100) * 100) / 100 : 0;
  const leviesTotal = Math.round((nhilAmount + getfundAmount + covidAmount) * 100) / 100;
  const vatBase = Math.round((base + leviesTotal) * 100) / 100;
  const vatAmount = vatApplied ? Math.round(vatBase * (vatRate / 100) * 100) / 100 : 0;

  const configuredRules = Array.isArray(taxSettings?.customTaxes) ? taxSettings!.customTaxes : [];
  const hasSelection = Array.isArray(options?.selectedCustomTaxIds);
  const selectedSet = hasSelection ? new Set(options!.selectedCustomTaxIds!) : null;
  const customTaxes: AppliedCustomTax[] = [];
  for (const rule of configuredRules) {
    if (!rule || !rule.active) continue;
    if (selectedSet) {
      if (!selectedSet.has(rule.id)) continue;
    } else if (rule.applyByDefault === false) {
      continue;
    }
    const rate = Math.max(0, Number(rule.rate || 0));
    const amount = Math.round(base * (rate / 100) * 100) / 100;
    customTaxes.push({
      id: rule.id,
      name: rule.name,
      rate,
      amount,
    });
  }
  const customTaxTotal = Math.round(customTaxes.reduce((s, t) => s + t.amount, 0) * 100) / 100;
  const totalGraTax = Math.round((leviesTotal + vatAmount + customTaxTotal) * 100) / 100;

  return {
    leviesApplied,
    vatApplied,
    nhilRate,
    getfundRate,
    covidRate,
    vatRate,
    nhilAmount,
    getfundAmount,
    covidAmount,
    leviesTotal,
    vatAmount,
    customTaxes,
    customTaxTotal,
    totalGraTax,
  };
}

const ABBR_STOP_WORDS = new Set([
  'AND',
  'OF',
  'THE',
  'FOR',
  'IN',
  'AT',
  'BY',
  'LTD',
  'LIMITED',
  'INC',
  'LLC',
  'PLC',
  'CO',
]);

function deriveRawAbbreviation(name: string): string {
  const cleaned = String(name || '')
    .toUpperCase()
    .replace(/[^A-Z0-9\s]+/g, ' ')
    .trim();
  if (!cleaned) return 'BIZ';
  const tokens = cleaned.split(/\s+/).filter(Boolean);
  const meaningful = tokens.filter((t) => !ABBR_STOP_WORDS.has(t));
  const source = meaningful.length > 0 ? meaningful : tokens;
  if (source.length === 1) {
    return source[0].slice(0, 4).padEnd(2, 'X');
  }
  const initials = source
    .map((w) => w[0])
    .join('')
    .slice(0, 4);
  return initials.length >= 2 ? initials : cleaned.replace(/\s+/g, '').slice(0, 3);
}

/**
 * Generates a unique uppercase abbreviation (2–5 chars) for a business based on its name,
 * deterministically disambiguating collisions across all businesses in the workspace.
 */
export function getBusinessAbbreviation(
  businessId: string,
  businesses: ReadonlyArray<{ id: string; name?: string; tradingName?: string }>
): string {
  const ordered = businesses.slice().sort((a, b) => a.id.localeCompare(b.id));
  const assigned = new Map<string, string>();
  const used = new Set<string>();
  for (const b of ordered) {
    const base = deriveRawAbbreviation(b.name || b.tradingName || b.id);
    let candidate = base;
    let suffix = 2;
    while (used.has(candidate)) {
      candidate = `${base.slice(0, 3)}${suffix}`;
      suffix += 1;
    }
    used.add(candidate);
    assigned.set(b.id, candidate);
  }
  const hit = assigned.get(businessId);
  if (hit) return hit;
  const fallback = businesses.find((b) => b.id === businessId);
  return deriveRawAbbreviation(fallback?.name || fallback?.tradingName || 'BIZ');
}

/**
 * Builds a unique per-business document prefix such as "SWPD-INV-2026-" or "GGPP-QT-2026-".
 */
export function buildBusinessDocPrefix(
  kind: 'INV' | 'QT',
  businessId: string,
  businesses: ReadonlyArray<{ id: string; name?: string; tradingName?: string }>,
  year: number = new Date().getFullYear()
): string {
  const abbr = getBusinessAbbreviation(businessId, businesses);
  return `${abbr}-${kind}-${year}-`;
}

