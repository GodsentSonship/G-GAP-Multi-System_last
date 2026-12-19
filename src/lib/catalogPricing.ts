import type {
  CatalogItem,
  DimensionUnit,
  LargeFormatMaterial,
  LargeFormatSubCategory,
} from '../types/ggap.ts';

export interface CatalogPricingOptions {
  flexyNonDesignerRate: number;
  flexyDesignerRate: number;
  savNonDesignerRate: number;
  savDesignerRate: number;
  productionCostPercent: number;
  recalculateLargeFormatPrices?: boolean;
  recalculateCost?: boolean;
  onlyMissingPrices?: boolean;
  onlyMissingCost?: boolean;
}

export interface CatalogPricingPreviewItem {
  id: string;
  code: string;
  name: string;
  isLargeFormat: boolean;
  hasDimensions: boolean;
  material?: LargeFormatMaterial;
  subCategory?: LargeFormatSubCategory;
  areaSqft?: number;
  oldCostPrice: number;
  newCostPrice: number;
  oldUnitPrice: number;
  newUnitPrice: number;
  oldDesignerUnitPrice?: number;
  newDesignerUnitPrice?: number;
  oldMarginPercent: number;
  newMarginPercent: number;
  designerMarginPercent?: number;
  pricePerSqft?: number;
  designerPricePerSqft?: number;
  changed: boolean;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function isLfCategory(category?: string | null): boolean {
  const val = String(category || '').trim().toLowerCase();
  return val === 'large format printing' || val === 'labels';
}

function resolveLfSubCategory(item: Pick<CatalogItem, 'category' | 'subCategory' | 'material' | 'name'>): LargeFormatSubCategory {
  const sub = String(item.subCategory || '').trim().toLowerCase();
  if (sub.includes('label')) return 'labels';
  if (sub === 'sav' || sub.includes('sticker') || sub.includes('vinyl') || sub.includes('adhesive')) return 'sav';
  if (sub === 'banner' || sub.includes('flex') || sub.includes('tarpaulin') || sub.includes('mesh')) return 'banner';

  if (String(item.category || '').trim().toLowerCase() === 'labels') return 'labels';

  const mat = String(item.material || '').trim().toLowerCase();
  const name = String(item.name || '').trim().toLowerCase();
  if (name.includes('label')) return 'labels';
  if (mat === 'sav' || mat.includes('sticker') || mat.includes('vinyl')) return 'sav';
  if (mat === 'banner' || mat.includes('flex')) return 'banner';
  if (name.includes('sav') || name.includes('sticker') || name.includes('vinyl')) return 'sav';
  return 'banner';
}

function resolveDimUnit(raw?: string | null): DimensionUnit {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'in' || val === 'inch' || val === 'inches' || val === '"' || val.includes('inch')) {
    return 'inches';
  }
  return 'ft';
}

export function computeMarginPercent(sellPrice: number, costPrice: number): number {
  if (!Number.isFinite(sellPrice) || sellPrice <= 0) return 0;
  return round2(((sellPrice - costPrice) / sellPrice) * 100);
}

/**
 * Pure, shared pricing recalculation formula used by both the CEO/Admin
 * Products & Services calculator preview and the Express persistence endpoint.
 * - Large Format items (including Labels): computes Non-Designer & Designer
 *   prices using the configured Flexy/SAV sq.ft rates (Labels & SAV use SAV).
 * - Non-Large Format items: preserves selling price and leaves Designer unset.
 * - Cost price: computed from Non-Designer selling price * (productionCostPercent / 100).
 * - Margin: computed from (price - cost) / price * 100 for both tiers.
 */
export function computeCatalogItemPricing(
  item: CatalogItem,
  opts: CatalogPricingOptions
): CatalogPricingPreviewItem {
  const flexyStd = Math.max(0, Number(opts.flexyNonDesignerRate) || 0);
  const flexyDes = Math.max(0, Number(opts.flexyDesignerRate) || 0);
  const savStd = Math.max(0, Number(opts.savNonDesignerRate) || 0);
  const savDes = Math.max(0, Number(opts.savDesignerRate) || 0);
  const costPct = Math.min(100, Math.max(0, Number(opts.productionCostPercent) || 0));

  const recalcLf = opts.recalculateLargeFormatPrices !== false;
  const recalcCost = opts.recalculateCost !== false;
  const onlyMissingPrices = Boolean(opts.onlyMissingPrices);
  const onlyMissingCost = Boolean(opts.onlyMissingCost);

  const oldUnitPrice = round2(Math.max(0, Number(item.unitPrice) || 0));
  const oldCostPrice = round2(Math.max(0, Number(item.costPrice) || 0));
  const oldDesignerUnitPrice =
    item.designerUnitPrice !== undefined && item.designerUnitPrice !== null && Number.isFinite(Number(item.designerUnitPrice))
      ? round2(Math.max(0, Number(item.designerUnitPrice)))
      : undefined;

  const isLF = isLfCategory(item.category);
  let newUnitPrice = oldUnitPrice;
  let newDesignerUnitPrice = isLF ? oldDesignerUnitPrice : undefined;
  let nextPricePerSqft = isLF ? item.pricePerSqft : undefined;
  let nextDesignerPricePerSqft = isLF ? item.designerPricePerSqft : undefined;
  let subCategory: LargeFormatSubCategory | undefined;
  let material: LargeFormatMaterial | undefined;
  let hasDimensions = false;
  let areaSqft: number | undefined;

  if (isLF) {
    subCategory = resolveLfSubCategory(item);
    material = subCategory === 'labels' || subCategory === 'sav' ? 'sav' : 'banner';
    const stdRate = material === 'sav' ? savStd : flexyStd;
    const desRate = material === 'sav' ? savDes : flexyDes;
    const L = Number(item.length || 0);
    const B = Number(item.breadth || 0);
    hasDimensions = Number.isFinite(L) && Number.isFinite(B) && L > 0 && B > 0;
    const dimUnit = resolveDimUnit(item.dimensionUnit || item.unit);
    const areaRaw = hasDimensions ? (dimUnit === 'inches' ? (L * B) / 144 : L * B) : 1;
    areaSqft = hasDimensions ? round2(areaRaw) : undefined;

    if (recalcLf) {
      const missingStd = oldUnitPrice <= 0;
      const missingDes = oldDesignerUnitPrice === undefined || oldDesignerUnitPrice <= 0;
      if (!onlyMissingPrices || missingStd) {
        newUnitPrice = round2(areaRaw * stdRate);
        nextPricePerSqft = round2(stdRate);
      }
      if (!onlyMissingPrices || missingDes) {
        newDesignerUnitPrice = round2(areaRaw * desRate);
        nextDesignerPricePerSqft = round2(desRate);
      }
    }
  }

  let newCostPrice = oldCostPrice;
  if (recalcCost && newUnitPrice > 0) {
    if (!onlyMissingCost || oldCostPrice <= 0) {
      newCostPrice = round2(newUnitPrice * (costPct / 100));
    }
  }

  const oldMarginPercent = computeMarginPercent(oldUnitPrice, oldCostPrice);
  const newMarginPercent = computeMarginPercent(newUnitPrice, newCostPrice);
  const designerMarginPercent =
    isLF && newDesignerUnitPrice !== undefined
      ? computeMarginPercent(newDesignerUnitPrice, newCostPrice)
      : undefined;

  const changed =
    newCostPrice !== oldCostPrice ||
    newUnitPrice !== oldUnitPrice ||
    (isLF && (newDesignerUnitPrice ?? null) !== (oldDesignerUnitPrice ?? null)) ||
    (isLF && (nextPricePerSqft ?? null) !== (item.pricePerSqft ?? null)) ||
    (isLF && (nextDesignerPricePerSqft ?? null) !== (item.designerPricePerSqft ?? null));

  return {
    id: item.id,
    code: item.code,
    name: item.name,
    isLargeFormat: isLF,
    hasDimensions,
    material,
    subCategory,
    areaSqft,
    oldCostPrice,
    newCostPrice,
    oldUnitPrice,
    newUnitPrice,
    oldDesignerUnitPrice,
    newDesignerUnitPrice,
    oldMarginPercent,
    newMarginPercent,
    designerMarginPercent,
    pricePerSqft: nextPricePerSqft,
    designerPricePerSqft: nextDesignerPricePerSqft,
    changed,
  };
}
