import type {
  AssetCondition,
  AssetDepreciationMethod,
  AssetStatus,
  FixedAsset,
  FixedAssetCategory,
} from '../types/ggap';

export const ASSET_CATEGORY_LABELS: Record<FixedAssetCategory, string> = {
  machinery_equipment: 'Machinery & Press Equipment',
  computers_it: 'Computers & IT Hardware',
  office_electronics: 'Office Electronics & Printers',
  vehicles: 'Vehicles & Motorcycles',
  furniture_fixtures: 'Furniture & Fixtures',
  tools_instruments: 'Workshop Tools & Instruments',
  buildings_land: 'Buildings & Land',
  other: 'Other Fixed Assets',
};

export const ASSET_CONDITION_LABELS: Record<AssetCondition, string> = {
  excellent: 'Excellent',
  good: 'Good',
  fair: 'Fair',
  needs_repair: 'Needs Repair',
  retired: 'Retired',
};

export const ASSET_STATUS_LABELS: Record<AssetStatus, string> = {
  active: 'Active in Service',
  maintenance: 'Under Maintenance',
  disposed: 'Disposed / Sold',
  written_off: 'Written Off',
};

export const DEPRECIATION_METHOD_LABELS: Record<AssetDepreciationMethod, string> = {
  straight_line: 'Straight-Line',
  declining_balance: 'Declining Balance (2x)',
  none: 'Non-Depreciable',
};

export interface AssetValuation {
  purchaseCost: number;
  salvageValue: number;
  monthlyDepr: number;
  annualDepr: number;
  accumulatedDepr: number;
  netBookValue: number;
  depreciatedPct: number;
  monthsElapsed: number;
  totalMonths: number;
  remainingMonths: number;
  isFullyDepreciated: boolean;
  isDisposedAsOfDate: boolean;
  maintenanceTotal: number;
}

function parseIsoDate(dateStr?: string): Date | null {
  if (!dateStr) return null;
  const clean = dateStr.slice(0, 10);
  const parts = clean.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  const [y, m, d] = parts;
  return new Date(y, m - 1, d);
}

function diffFullMonths(startStr: string, endStr: string): number {
  const s = parseIsoDate(startStr);
  const e = parseIsoDate(endStr);
  if (!s || !e || e.getTime() < s.getTime()) return 0;
  let months = (e.getFullYear() - s.getFullYear()) * 12 + (e.getMonth() - s.getMonth());
  if (e.getDate() < s.getDate()) {
    months = Math.max(0, months - 1);
  }
  return Math.max(0, months);
}

function round2(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

export function computeAssetValuation(
  asset: Pick<
    FixedAsset,
    | 'purchaseDate'
    | 'purchaseCost'
    | 'salvageValue'
    | 'usefulLifeYears'
    | 'depreciationMethod'
    | 'status'
    | 'disposalDate'
    | 'maintenanceLogs'
  >,
  asOfDateStr?: string
): AssetValuation {
  const purchaseCost = Math.max(0, round2(Number(asset.purchaseCost || 0)));
  const salvageValue = Math.min(purchaseCost, Math.max(0, round2(Number(asset.salvageValue || 0))));
  const lifeYears = Math.max(0, Number(asset.usefulLifeYears || 0));
  const totalMonths = lifeYears > 0 ? Math.max(1, Math.round(lifeYears * 12)) : 0;
  const asOf = (asOfDateStr || new Date().toISOString()).slice(0, 10);
  const purchaseDay = (asset.purchaseDate || asOf).slice(0, 10);

  const maintenanceTotal = round2(
    (asset.maintenanceLogs || []).reduce((s, l) => s + Math.max(0, Number(l.cost || 0)), 0)
  );

  const disposedDate = asset.disposalDate ? asset.disposalDate.slice(0, 10) : '';
  const isClosed = asset.status === 'disposed' || asset.status === 'written_off';
  const isDisposedAsOfDate = Boolean(
    isClosed && (!disposedDate || asOf >= disposedDate)
  );

  if (asOf < purchaseDay) {
    return {
      purchaseCost,
      salvageValue,
      monthlyDepr: 0,
      annualDepr: 0,
      accumulatedDepr: 0,
      netBookValue: 0,
      depreciatedPct: 0,
      monthsElapsed: 0,
      totalMonths,
      remainingMonths: totalMonths,
      isFullyDepreciated: false,
      isDisposedAsOfDate: false,
      maintenanceTotal,
    };
  }

  const effectiveEnd =
    isClosed && disposedDate && disposedDate < asOf ? disposedDate : asOf;

  const depreciableBase = Math.max(0, round2(purchaseCost - salvageValue));
  if (
    asset.depreciationMethod === 'none' ||
    lifeYears <= 0 ||
    totalMonths <= 0 ||
    depreciableBase <= 0
  ) {
    return {
      purchaseCost,
      salvageValue,
      monthlyDepr: 0,
      annualDepr: 0,
      accumulatedDepr: 0,
      netBookValue: isDisposedAsOfDate ? 0 : purchaseCost,
      depreciatedPct: 0,
      monthsElapsed: diffFullMonths(purchaseDay, effectiveEnd),
      totalMonths,
      remainingMonths: 0,
      isFullyDepreciated: false,
      isDisposedAsOfDate,
      maintenanceTotal,
    };
  }

  const rawElapsed = diffFullMonths(purchaseDay, effectiveEnd);
  const monthsElapsed = Math.min(totalMonths, rawElapsed);
  const remainingMonths = Math.max(0, totalMonths - monthsElapsed);

  let accumulatedDepr = 0;
  let monthlyDepr = 0;
  let annualDepr = 0;

  if (asset.depreciationMethod === 'declining_balance') {
    const monthlyRate = Math.min(0.95, 2 / totalMonths);
    let book = purchaseCost;
    for (let m = 0; m < monthsElapsed; m += 1) {
      if (book <= salvageValue) break;
      const step = Math.min(book - salvageValue, book * monthlyRate);
      book -= step;
    }
    accumulatedDepr = Math.min(depreciableBase, round2(purchaseCost - book));
    const currentRemainingOverSalvage = Math.max(0, book - salvageValue);
    monthlyDepr = isDisposedAsOfDate
      ? 0
      : round2(Math.min(currentRemainingOverSalvage, book * monthlyRate));
    annualDepr = round2(monthlyDepr * 12);
  } else {
    monthlyDepr = isDisposedAsOfDate ? 0 : round2(depreciableBase / totalMonths);
    annualDepr = isDisposedAsOfDate ? 0 : round2(depreciableBase / lifeYears);
    accumulatedDepr =
      monthsElapsed >= totalMonths
        ? depreciableBase
        : Math.min(depreciableBase, round2((depreciableBase / totalMonths) * monthsElapsed));
  }

  const activeNbv = Math.max(salvageValue, round2(purchaseCost - accumulatedDepr));
  const netBookValue = isDisposedAsOfDate ? 0 : activeNbv;
  const depreciatedPct =
    depreciableBase > 0
      ? Math.min(100, Math.round((accumulatedDepr / depreciableBase) * 100))
      : 0;

  return {
    purchaseCost,
    salvageValue,
    monthlyDepr,
    annualDepr,
    accumulatedDepr,
    netBookValue,
    depreciatedPct,
    monthsElapsed,
    totalMonths,
    remainingMonths,
    isFullyDepreciated: accumulatedDepr >= depreciableBase - 0.01,
    isDisposedAsOfDate,
    maintenanceTotal,
  };
}

export function computeDepreciationInRange(
  asset: FixedAsset,
  fromDate?: string,
  toDate?: string
): number {
  if (asset.depreciationMethod === 'none' || asset.usefulLifeYears <= 0) return 0;
  const to = (toDate || new Date().toISOString()).slice(0, 10);
  const endAccum = computeAssetValuation(asset, to).accumulatedDepr;
  if (!fromDate) return endAccum;
  const d = parseIsoDate(fromDate);
  if (!d) return endAccum;
  d.setDate(d.getDate() - 1);
  const dayBeforeFrom = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
  const startAccum = computeAssetValuation(asset, dayBeforeFrom).accumulatedDepr;
  return Math.max(0, round2(endAccum - startAccum));
}

export interface DepreciationScheduleRow {
  yearNumber: number;
  yearLabel: string;
  openingNbv: number;
  annualDepr: number;
  accumulatedDepr: number;
  closingNbv: number;
}

export function buildAssetDepreciationSchedule(asset: FixedAsset): DepreciationScheduleRow[] {
  const purchaseCost = Math.max(0, round2(Number(asset.purchaseCost || 0)));
  const salvageValue = Math.min(purchaseCost, Math.max(0, round2(Number(asset.salvageValue || 0))));
  const lifeYears = Math.max(0, Math.round(Number(asset.usefulLifeYears || 0)));
  if (asset.depreciationMethod === 'none' || lifeYears <= 0 || purchaseCost <= salvageValue) {
    return [];
  }

  const startYear = Number((asset.purchaseDate || new Date().toISOString()).slice(0, 4)) || new Date().getFullYear();
  const rows: DepreciationScheduleRow[] = [];
  let book = purchaseCost;
  let accum = 0;
  const depreciableBase = round2(purchaseCost - salvageValue);

  if (asset.depreciationMethod === 'declining_balance') {
    const annualRate = Math.min(0.95, 2 / lifeYears);
    for (let y = 1; y <= lifeYears; y += 1) {
      const openingNbv = round2(book);
      let depr = round2(Math.min(book - salvageValue, book * annualRate));
      if (y === lifeYears && book - depr > salvageValue) {
        depr = round2(book - salvageValue);
      }
      accum = Math.min(depreciableBase, round2(accum + depr));
      book = Math.max(salvageValue, round2(purchaseCost - accum));
      rows.push({
        yearNumber: y,
        yearLabel: `Year ${y} (${startYear + y - 1})`,
        openingNbv,
        annualDepr: depr,
        accumulatedDepr: accum,
        closingNbv: book,
      });
    }
    return rows;
  }

  const standardAnnual = round2(depreciableBase / lifeYears);
  for (let y = 1; y <= lifeYears; y += 1) {
    const openingNbv = round2(book);
    const depr = y === lifeYears ? round2(book - salvageValue) : Math.min(round2(book - salvageValue), standardAnnual);
    accum = Math.min(depreciableBase, round2(accum + depr));
    book = Math.max(salvageValue, round2(purchaseCost - accum));
    rows.push({
      yearNumber: y,
      yearLabel: `Year ${y} (${startYear + y - 1})`,
      openingNbv,
      annualDepr: depr,
      accumulatedDepr: accum,
      closingNbv: book,
    });
  }
  return rows;
}

export function daysUntilDate(dateStr?: string): number | null {
  const target = parseIsoDate(dateStr);
  if (!target) return null;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / 86400000);
}
