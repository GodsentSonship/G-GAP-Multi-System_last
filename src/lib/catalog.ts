import { downloadXlsxWorkbook, readSpreadsheetSheets } from './spreadsheet';
import type {
  Business,
  CatalogCategory,
  CatalogItem,
  DimensionUnit,
  LargeFormatMaterial,
  LargeFormatSubCategory,
} from '../types/ggap';

export const CATALOG_CATEGORIES: readonly CatalogCategory[] = [
  'Large Format Printing',
  'Labels',
  'General Printing',
  'Customization',
  'Frames',
  'Publications',
  'Others',
] as const;

/** Top-level categories shown in UI pickers (Labels is a sub-category of Large Format Printing) */
export const UI_CATALOG_CATEGORIES: readonly CatalogCategory[] = [
  'Large Format Printing',
  'General Printing',
  'Customization',
  'Frames',
  'Publications',
  'Others',
] as const;

export const LARGE_FORMAT_CATEGORY: CatalogCategory = 'Large Format Printing';
export const LABELS_CATEGORY: CatalogCategory = 'Labels';

export const LARGE_FORMAT_SUBCATEGORIES: ReadonlyArray<{
  value: LargeFormatSubCategory;
  label: string;
  material: LargeFormatMaterial;
}> = [
  { value: 'labels', label: 'Labels', material: 'sav' },
  { value: 'banner', label: 'Banner (Flexy)', material: 'banner' },
  { value: 'sav', label: 'SAV (Sticker)', material: 'sav' },
] as const;

export function isLabelsCategory(category?: string | null): boolean {
  return String(category || '').trim().toLowerCase() === LABELS_CATEGORY.toLowerCase();
}

export function isSavOnlyCategory(category?: string | null, subCategory?: string | null): boolean {
  return isLabelsCategory(category) || String(subCategory || '').trim().toLowerCase() === 'labels';
}

/**
 * 'Large Format Printing' (including legacy 'Labels' rows) uses sq.ft dimension sizing
 * and Designer vs Non-Designer pricing. Labels & SAV use SAV / Sticker rates; Banner uses Flexy rates.
 */
export function isLargeFormatCategory(category?: string | null): boolean {
  const val = String(category || '').trim().toLowerCase();
  return val === LARGE_FORMAT_CATEGORY.toLowerCase() || val === LABELS_CATEGORY.toLowerCase();
}

export function normalizeLargeFormatSubCategory(
  rawSub?: string | null,
  category?: string | null,
  material?: string | null,
  itemName?: string | null
): LargeFormatSubCategory {
  const sub = String(rawSub || '').trim().toLowerCase();
  if (sub.includes('label')) return 'labels';
  if (sub === 'sav' || sub.includes('sticker') || sub.includes('vinyl') || sub.includes('adhesive')) return 'sav';
  if (sub === 'banner' || sub.includes('flex') || sub.includes('tarpaulin') || sub.includes('mesh')) return 'banner';

  if (isLabelsCategory(category)) return 'labels';

  const mat = String(material || '').trim().toLowerCase();
  const name = String(itemName || '').trim().toLowerCase();
  if (name.includes('label')) return 'labels';
  if (mat === 'sav' || mat.includes('sticker') || mat.includes('vinyl')) return 'sav';
  if (mat === 'banner' || mat.includes('flex')) return 'banner';
  if (name.includes('sav') || name.includes('sticker') || name.includes('vinyl')) return 'sav';
  return 'banner';
}

export function getLargeFormatSubCategory(
  item?: {
    category?: string | null;
    subCategory?: string | null;
    material?: string | null;
    name?: string | null;
  } | null
): LargeFormatSubCategory | null {
  if (!item || !isLargeFormatCategory(item.category)) return null;
  return normalizeLargeFormatSubCategory(item.subCategory, item.category, item.material, item.name);
}

export function getLargeFormatSubCategoryLabel(sub?: LargeFormatSubCategory | string | null): string {
  const s = String(sub || '').trim().toLowerCase();
  if (s === 'labels') return 'Labels';
  if (s === 'sav') return 'SAV (Sticker)';
  if (s === 'banner') return 'Banner (Flexy)';
  return '';
}

export function subCategoryToMaterial(sub?: LargeFormatSubCategory | string | null): LargeFormatMaterial {
  const s = String(sub || '').trim().toLowerCase();
  return s === 'labels' || s === 'sav' ? 'sav' : 'banner';
}

export function getDisplayCatalogCategory(category?: string | null): CatalogCategory {
  if (isLabelsCategory(category)) return LARGE_FORMAT_CATEGORY;
  return (category as CatalogCategory) || 'Others';
}

export function matchesCategoryAndSubCategory(
  item: Pick<CatalogItem, 'category' | 'subCategory' | 'material' | 'name'>,
  categoryFilter: string,
  subCategoryFilter: string = 'all'
): boolean {
  if (categoryFilter === 'all') {
    if (subCategoryFilter === 'all') return true;
    return getLargeFormatSubCategory(item) === subCategoryFilter;
  }
  if (categoryFilter === LARGE_FORMAT_CATEGORY) {
    if (!isLargeFormatCategory(item.category)) return false;
    if (subCategoryFilter === 'all') return true;
    return getLargeFormatSubCategory(item) === subCategoryFilter;
  }
  return (item.category || 'Others') === categoryFilter;
}

export function normalizeCatalogCategory(raw?: string | null): CatalogCategory {
  const val = String(raw || '').trim().toLowerCase();
  if (!val) return 'Others';
  if (val.includes('label')) {
    return 'Labels';
  }
  if (
    val.includes('large') ||
    val.includes('banner') ||
    val.includes('flexy') ||
    val.includes('sav') ||
    val.includes('vinyl') ||
    val.includes('wide')
  ) {
    return 'Large Format Printing';
  }
  if (
    val.includes('general') ||
    val.includes('flyer') ||
    val.includes('card') ||
    val.includes('poster') ||
    val.includes('offset') ||
    val.includes('digital')
  ) {
    return 'General Printing';
  }
  if (
    val.includes('custom') ||
    val.includes('mug') ||
    val.includes('shirt') ||
    val.includes('brand') ||
    val.includes('gift') ||
    val.includes('souvenir') ||
    val.includes('engraving')
  ) {
    return 'Customization';
  }
  if (val.includes('frame') || val.includes('canvas') || val.includes('mount') || val.includes('plaque')) {
    return 'Frames';
  }
  if (
    val.includes('pub') ||
    val.includes('book') ||
    val.includes('magazine') ||
    val.includes('journal') ||
    val.includes('brochure') ||
    val.includes('funeral') ||
    val.includes('programme') ||
    val.includes('report')
  ) {
    return 'Publications';
  }
  const exact = CATALOG_CATEGORIES.find((c) => c.toLowerCase() === val);
  return exact || 'Others';
}

export function normalizeLargeFormatMaterial(
  raw?: string | null,
  itemName?: string | null
): LargeFormatMaterial {
  const mat = String(raw || '').trim().toLowerCase();
  if (mat.includes('sav') || mat.includes('sticker') || mat.includes('vinyl') || mat.includes('adhesive')) {
    return 'sav';
  }
  if (mat.includes('banner') || mat.includes('flex') || mat.includes('tarpaulin') || mat.includes('mesh')) {
    return 'banner';
  }
  const name = String(itemName || '').trim().toLowerCase();
  if (name.includes('sav') || name.includes('sticker') || name.includes('vinyl') || name.includes('adhesive')) {
    return 'sav';
  }
  return 'banner';
}

export function enforceCategoryMaterial(
  category?: string | null,
  material?: LargeFormatMaterial | null,
  itemName?: string | null,
  subCategory?: LargeFormatSubCategory | null
): LargeFormatMaterial {
  if (isSavOnlyCategory(category, subCategory)) return 'sav';
  if (subCategory) return subCategoryToMaterial(subCategory);
  return material || normalizeLargeFormatMaterial(undefined, itemName);
}

export function normalizeDimensionUnit(raw?: string | null): DimensionUnit {
  const val = String(raw || '').trim().toLowerCase();
  if (
    val === 'in' ||
    val === 'inch' ||
    val === 'inches' ||
    val === '"' ||
    val.includes('inch')
  ) {
    return 'inches';
  }
  return 'ft';
}

export function getBusinessSqftRates(
  material: LargeFormatMaterial,
  business?: Business | null
): { nonDesignerRate: number; designerRate: number } {
  if (material === 'sav') {
    return {
      nonDesignerRate: Number(business?.savPricePerSqft ?? 3.5),
      designerRate: Number(business?.savPricePerSqftDesigner ?? 2.6),
    };
  }
  return {
    nonDesignerRate: Number(business?.flexyPricePerSqft ?? 4),
    designerRate: Number(business?.flexyPricePerSqftDesigner ?? 3),
  };
}

export interface LargeFormatCalculation {
  areaSqft: number;
  nonDesignerRate: number;
  designerRate: number;
  nonDesignerPrice: number;
  designerPrice: number;
}

/**
 * Calculates area in sq.ft and both Non-Designer & Designer prices for Large Format items:
 * - ft:     (L * B) * sqftRate
 * - inches: (L * B / 144) * sqftRate
 */
export function calculateLargeFormatPricing(params: {
  length: number;
  breadth: number;
  unit: DimensionUnit;
  material: LargeFormatMaterial;
  business?: Business | null;
  customNonDesignerRate?: number;
  customDesignerRate?: number;
}): LargeFormatCalculation {
  const L = Math.max(0, Number(params.length || 0));
  const B = Math.max(0, Number(params.breadth || 0));
  const areaRaw = params.unit === 'inches' ? (L * B) / 144 : L * B;
  const rates = getBusinessSqftRates(params.material, params.business);
  const nonDesignerRate =
    params.customNonDesignerRate !== undefined && params.customNonDesignerRate > 0
      ? params.customNonDesignerRate
      : rates.nonDesignerRate;
  const designerRate =
    params.customDesignerRate !== undefined && params.customDesignerRate > 0
      ? params.customDesignerRate
      : rates.designerRate;
  return {
    areaSqft: Math.round(areaRaw * 100) / 100,
    nonDesignerRate,
    designerRate,
    nonDesignerPrice: Math.round(areaRaw * nonDesignerRate * 100) / 100,
    designerPrice: Math.round(areaRaw * designerRate * 100) / 100,
  };
}

/**
 * Returns the effective unit price for a catalog item given the pricing tier.
 * Designer vs Non-Designer differentiation applies ONLY to Large Format Printing items.
 */
export function getEffectiveItemPrice(
  item: CatalogItem,
  pricingTier: 'standard' | 'designer'
): number {
  if (isLargeFormatCategory(item.category) && pricingTier === 'designer') {
    const des = item.designerUnitPrice ?? item.designerPricePerSqft;
    if (typeof des === 'number' && !Number.isNaN(des) && des >= 0) {
      return des;
    }
  }
  return Number(item.unitPrice || 0);
}

/**
 * Returns the per-sq.ft rate for a Large Format Printing item (or fallback business rate).
 */
export function getLargeFormatSqftRate(
  item: CatalogItem | undefined,
  pricingTier: 'standard' | 'designer',
  fallbackMaterial: 'flexy' | 'sav' | 'paper' | 'other' | LargeFormatMaterial,
  business?: Business | null
): number {
  if (item && isLargeFormatCategory(item.category)) {
    const hasDimensions = Boolean(item.length && item.breadth && item.length > 0 && item.breadth > 0);
    if (pricingTier === 'designer') {
      const des = hasDimensions ? item.designerPricePerSqft : item.designerPricePerSqft ?? item.designerUnitPrice;
      if (typeof des === 'number' && !Number.isNaN(des) && des > 0) return des;
    }
    const std = hasDimensions ? item.pricePerSqft : item.pricePerSqft ?? item.unitPrice;
    if (typeof std === 'number' && !Number.isNaN(std) && std > 0) return std;
  }
  const mat: LargeFormatMaterial =
    item && isSavOnlyCategory(item.category)
      ? 'sav'
      : fallbackMaterial === 'sav'
        ? 'sav'
        : item?.material === 'sav'
          ? 'sav'
          : 'banner';
  const rates = getBusinessSqftRates(mat, business);
  return pricingTier === 'designer' ? rates.designerRate : rates.nonDesignerRate;
}

export interface ParsedCatalogRow {
  rowNumber: number;
  code: string;
  name: string;
  category: CatalogCategory;
  subCategory?: LargeFormatSubCategory;
  kind: 'service' | 'product';
  unit: string;
  /** May be null before clicking "Calculate Prices" on Large Format rows with Length & Breadth */
  unitPrice: number | null;
  designerUnitPrice?: number;
  pricePerSqft?: number;
  designerPricePerSqft?: number;
  material?: LargeFormatMaterial;
  length?: number;
  breadth?: number;
  dimensionUnit?: DimensionUnit;
  areaSqft?: number;
  priceCalculated?: boolean;
  costPrice?: number;
  taxRate: number;
  status: 'active' | 'inactive';
}

export function calculateBulkLargeFormatRows(
  rows: ParsedCatalogRow[],
  business?: Business | null
): { rows: ParsedCatalogRow[]; calculatedCount: number } {
  let calculatedCount = 0;
  const next = rows.map((row) => {
    if (!isLargeFormatCategory(row.category)) return row;
    if (!row.length || !row.breadth || row.length <= 0 || row.breadth <= 0) return row;
    const subCategory = normalizeLargeFormatSubCategory(
      row.subCategory,
      row.category,
      row.material,
      row.name
    );
    const material = enforceCategoryMaterial(row.category, row.material, row.name, subCategory);
    const dimUnit = row.dimensionUnit || normalizeDimensionUnit(row.unit);
    const calc = calculateLargeFormatPricing({
      length: row.length,
      breadth: row.breadth,
      unit: dimUnit,
      material,
      business,
    });
    calculatedCount += 1;
    return {
      ...row,
      subCategory,
      material,
      dimensionUnit: dimUnit,
      areaSqft: calc.areaSqft,
      unitPrice: calc.nonDesignerPrice,
      designerUnitPrice: calc.designerPrice,
      pricePerSqft: calc.nonDesignerRate,
      designerPricePerSqft: calc.designerRate,
      priceCalculated: true,
    };
  });
  return { rows: next, calculatedCount };
}

export function downloadCatalogTemplateXlsx(currency = 'GHS'): void {
  const sampleRows = [
    {
      SKU: 'LF-001',
      Name: 'Flexy Banner 5 x 3 ft',
      Category: 'Large Format Printing',
      'Sub-Category': 'Banner (Flexy)',
      Material: 'banner',
      Unit: 'ft',
      Length: 5,
      Breadth: 3,
      Kind: 'service',
      [`Non-Designer Price (${currency})`]: '',
      [`Designer Price (${currency})`]: '',
      [`Cost Price (${currency})`]: '',
      'Tax %': 0,
      Status: 'active',
    },
    {
      SKU: 'LF-002',
      Name: 'SAV Sticker 24 x 36 inches',
      Category: 'Large Format Printing',
      'Sub-Category': 'SAV (Sticker)',
      Material: 'sav',
      Unit: 'inches',
      Length: 24,
      Breadth: 36,
      Kind: 'service',
      [`Non-Designer Price (${currency})`]: '',
      [`Designer Price (${currency})`]: '',
      [`Cost Price (${currency})`]: '',
      'Tax %': 0,
      Status: 'active',
    },
    {
      SKU: 'LB-001',
      Name: 'Product Label Sticker 3 x 2 inches',
      Category: 'Large Format Printing',
      'Sub-Category': 'Labels',
      Material: 'sav',
      Unit: 'inches',
      Length: 3,
      Breadth: 2,
      Kind: 'service',
      [`Non-Designer Price (${currency})`]: '',
      [`Designer Price (${currency})`]: '',
      [`Cost Price (${currency})`]: '',
      'Tax %': 0,
      Status: 'active',
    },
    {
      SKU: 'GP-001',
      Name: 'A5 Full-Colour Flyers (100 pcs)',
      Category: 'General Printing',
      'Sub-Category': '',
      Material: '',
      Unit: 'pack',
      Length: '',
      Breadth: '',
      Kind: 'service',
      [`Non-Designer Price (${currency})`]: 120,
      [`Designer Price (${currency})`]: '',
      [`Cost Price (${currency})`]: 85,
      'Tax %': 0,
      Status: 'active',
    },
    {
      SKU: 'CU-001',
      Name: 'Branded Ceramic Mug',
      Category: 'Customization',
      'Sub-Category': '',
      Material: '',
      Unit: 'piece',
      Length: '',
      Breadth: '',
      Kind: 'product',
      [`Non-Designer Price (${currency})`]: 45,
      [`Designer Price (${currency})`]: '',
      [`Cost Price (${currency})`]: 28,
      'Tax %': 0,
      Status: 'active',
    },
    {
      SKU: 'FR-001',
      Name: 'A3 Wooden Picture Frame',
      Category: 'Frames',
      'Sub-Category': '',
      Material: '',
      Unit: 'piece',
      Length: '',
      Breadth: '',
      Kind: 'product',
      [`Non-Designer Price (${currency})`]: 95,
      [`Designer Price (${currency})`]: '',
      [`Cost Price (${currency})`]: 60,
      'Tax %': 0,
      Status: 'active',
    },
    {
      SKU: 'PB-001',
      Name: 'Funeral Brochure (16 Pages)',
      Category: 'Publications',
      'Sub-Category': '',
      Material: '',
      Unit: 'book',
      Length: '',
      Breadth: '',
      Kind: 'service',
      [`Non-Designer Price (${currency})`]: 18,
      [`Designer Price (${currency})`]: '',
      [`Cost Price (${currency})`]: 12,
      'Tax %': 0,
      Status: 'active',
    },
    {
      SKU: 'OT-001',
      Name: 'Graphic Design & Typesetting',
      Category: 'Others',
      'Sub-Category': '',
      Material: '',
      Unit: 'job',
      Length: '',
      Breadth: '',
      Kind: 'service',
      [`Non-Designer Price (${currency})`]: 80,
      [`Designer Price (${currency})`]: '',
      [`Cost Price (${currency})`]: 30,
      'Tax %': 0,
      Status: 'active',
    },
  ];

  const instructions = [
    { Column: 'SKU', Required: 'Optional', Notes: 'Unique item code. Leave blank to auto-generate.' },
    { Column: 'Name', Required: 'Required', Notes: 'Product or service name (e.g. Flexy Banner 5 x 3 ft).' },
    {
      Column: 'Category',
      Required: 'Required',
      Notes: `Must be one of: ${UI_CATALOG_CATEGORIES.join(' | ')}`,
    },
    {
      Column: 'Sub-Category',
      Required: 'Large Format only',
      Notes: 'For Large Format Printing, enter: Labels | Banner (Flexy) | SAV (Sticker). Labels & SAV always use SAV rates.',
    },
    {
      Column: 'Material',
      Required: 'Large Format only',
      Notes: 'Enter "banner" (flexy) or "sav" (sticker). Labels and SAV (Sticker) always use "sav".',
    },
    {
      Column: 'Unit',
      Required: 'Optional',
      Notes: 'For Large Format Printing, enter "ft" or "inches" to enable auto price calculation. Other units: piece, pack, book, job, set.',
    },
    {
      Column: 'Length',
      Required: 'Large Format auto-calc',
      Notes: 'Numeric length (L). Combined "Size" column like "5 x 3" or "24 x 36" is also supported.',
    },
    {
      Column: 'Breadth',
      Required: 'Large Format auto-calc',
      Notes: 'Numeric breadth (B). Formula: ft => (L * B) * sq.ft rate; inches => (L * B / 144) * sq.ft rate.',
    },
    { Column: 'Kind', Required: 'Optional', Notes: 'service or product (defaults to service).' },
    {
      Column: `Non-Designer Price (${currency})`,
      Required: 'Required (or blank for Large Format)',
      Notes: 'Leave blank for Large Format items with Length & Breadth, then click "Calculate Prices" after uploading.',
    },
    {
      Column: `Designer Price (${currency})`,
      Required: 'Large Format only',
      Notes: 'Calculated automatically when you click "Calculate Prices" for Large Format items; leave blank for other categories.',
    },
    {
      Column: `Cost Price (${currency})`,
      Required: 'Optional',
      Notes: 'Leave blank to calculate automatically using your business default cost ratio.',
    },
    { Column: 'Tax %', Required: 'Optional', Notes: 'Numeric percentage (e.g. 0, 12.5, 15). Defaults to 0.' },
    { Column: 'Status', Required: 'Optional', Notes: 'active or inactive (defaults to active).' },
  ];

  downloadXlsxWorkbook(
    [
      {
        name: 'Products_Services',
        rows: sampleRows,
        columnWidths: [12, 32, 24, 18, 12, 10, 10, 10, 10, 24, 22, 18, 9, 10],
      },
      {
        name: 'Instructions',
        rows: instructions,
        columnWidths: [28, 22, 80],
      },
    ],
    'GGAP-Products-Services-Template.xlsx'
  );
}

function pickCell(record: Record<string, unknown>, candidates: string[]): unknown {
  const entries = Object.entries(record);
  for (const cand of candidates) {
    const exact = entries.find(([k]) => k.trim().toLowerCase() === cand);
    if (exact && exact[1] !== '' && exact[1] !== undefined && exact[1] !== null) return exact[1];
  }
  for (const cand of candidates) {
    const partial = entries.find(([k]) => k.trim().toLowerCase().includes(cand));
    if (partial && partial[1] !== '' && partial[1] !== undefined && partial[1] !== null) return partial[1];
  }
  return undefined;
}

function parseNumber(val: unknown): number | undefined {
  if (val === undefined || val === null || val === '') return undefined;
  const cleaned = String(val).replace(/[^0-9.-]/g, '');
  if (!cleaned) return undefined;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : undefined;
}

function parseSizeString(raw: unknown): {
  length?: number;
  breadth?: number;
  unit?: DimensionUnit;
} {
  const str = String(raw || '').trim();
  if (!str) return {};
  const match = str.match(/(\d+(?:\.\d+)?)\s*(?:ft|feet|in|inch|inches|['"])?\s*[xX×*]\s*(\d+(?:\.\d+)?)/);
  if (!match) return {};
  const length = Number(match[1]);
  const breadth = Number(match[2]);
  if (!Number.isFinite(length) || !Number.isFinite(breadth) || length <= 0 || breadth <= 0) {
    return {};
  }
  const lower = str.toLowerCase();
  const unit: DimensionUnit | undefined =
    lower.includes('inch') || /\bin\b/.test(lower) || lower.includes('"')
      ? 'inches'
      : lower.includes('ft') || lower.includes('feet') || lower.includes("'")
        ? 'ft'
        : undefined;
  return { length, breadth, unit };
}

export async function parseCatalogExcelFile(
  file: File
): Promise<{ rows: ParsedCatalogRow[]; errors: string[] }> {
  const sheets = await readSpreadsheetSheets(file);
  const picked =
    sheets.find(
      (s) => s.sheetName.toLowerCase().includes('product') || s.sheetName.toLowerCase().includes('item')
    ) || sheets[0];
  if (!picked) {
    return { rows: [], errors: ['The uploaded workbook has no sheets.'] };
  }
  const rawRecords = picked.rows;
  if (rawRecords.length === 0) {
    return { rows: [], errors: ['No rows found in the uploaded file.'] };
  }

  const rows: ParsedCatalogRow[] = [];
  const errors: string[] = [];

  rawRecords.forEach((rec, i) => {
    const rowNumber = i + 2; // Excel row index (row 1 = header)
    const name = String(
      pickCell(rec, ['name', 'item name', 'product name', 'service name', 'description']) || ''
    ).trim();
    const code = String(pickCell(rec, ['sku', 'code', 'item code']) || '').trim();
    if (!name) {
      const hasAnyValue = Object.values(rec).some((v) => String(v ?? '').trim() !== '');
      if (hasAnyValue) errors.push(`Row ${rowNumber}: Missing required "Name".`);
      return;
    }

    const rawCat = String(pickCell(rec, ['category', 'group', 'department']) || '').trim();
    const rawSub = String(pickCell(rec, ['sub-category', 'subcategory', 'sub category', 'subtype']) || '').trim();
    const parsedCat = normalizeCatalogCategory(rawCat);
    const largeFormat = isLargeFormatCategory(parsedCat);
    const category: CatalogCategory = largeFormat ? LARGE_FORMAT_CATEGORY : parsedCat;

    const rawKind = String(pickCell(rec, ['kind', 'type']) || 'service').trim().toLowerCase();
    const kind: 'service' | 'product' = rawKind === 'product' ? 'product' : 'service';

    const rawUnit = String(pickCell(rec, ['size unit', 'dimension unit', 'unit', 'uom']) || '').trim();

    let length: number | undefined;
    let breadth: number | undefined;
    let dimensionUnit: DimensionUnit | undefined;
    let material: LargeFormatMaterial | undefined;
    let subCategory: LargeFormatSubCategory | undefined;

    if (largeFormat) {
      const rawMat = String(pickCell(rec, ['material', 'media', 'substrate']) || '').trim();
      subCategory = normalizeLargeFormatSubCategory(rawSub, parsedCat, rawMat, name);
      material = subCategoryToMaterial(subCategory);

      const lenVal = parseNumber(pickCell(rec, ['length', 'length (l)', 'len', 'l', 'height', 'h']));
      const brdVal = parseNumber(pickCell(rec, ['breadth', 'breath', 'breadth (b)', 'width', 'w', 'b']));
      if (lenVal !== undefined && lenVal > 0 && brdVal !== undefined && brdVal > 0) {
        length = lenVal;
        breadth = brdVal;
      } else {
        const sizeParsed = parseSizeString(
          pickCell(rec, ['size', 'dimension', 'dimensions', 'size (l x b)']) ?? name
        );
        if (sizeParsed.length && sizeParsed.breadth) {
          length = sizeParsed.length;
          breadth = sizeParsed.breadth;
          if (sizeParsed.unit) dimensionUnit = sizeParsed.unit;
        }
      }
      if (!dimensionUnit) {
        dimensionUnit = normalizeDimensionUnit(rawUnit);
      }
    }

    const hasDimensions = Boolean(largeFormat && length && breadth && length > 0 && breadth > 0);
    const unit = rawUnit || (hasDimensions ? dimensionUnit || 'ft' : largeFormat ? 'sq.ft' : 'piece');

    const unitPriceVal = parseNumber(
      pickCell(rec, [
        'non-designer price',
        'non designer price',
        'standard price',
        'selling price',
        'unit price',
        'price per sqft',
        'price',
      ])
    );

    if ((unitPriceVal === undefined || unitPriceVal < 0) && !hasDimensions) {
      errors.push(
        `Row ${rowNumber} ("${name}"): Missing selling price${
          largeFormat ? ' (or provide Length and Breadth to calculate automatically)' : ''
        }.`
      );
      return;
    }

    const designerVal = largeFormat
      ? parseNumber(pickCell(rec, ['designer price', 'designer rate', 'designer sqft']))
      : undefined;
    const costVal = parseNumber(pickCell(rec, ['cost price', 'cost']));
    const taxVal = parseNumber(pickCell(rec, ['tax %', 'tax rate', 'tax'])) ?? 0;
    const rawStatus = String(pickCell(rec, ['status']) || 'active').trim().toLowerCase();
    const status: 'active' | 'inactive' = rawStatus === 'inactive' ? 'inactive' : 'active';

    const areaSqft =
      hasDimensions && length && breadth
        ? Math.round((dimensionUnit === 'inches' ? (length * breadth) / 144 : length * breadth) * 100) / 100
        : undefined;

    rows.push({
      rowNumber,
      code,
      name,
      category,
      ...(largeFormat && subCategory ? { subCategory } : {}),
      kind,
      unit,
      unitPrice: unitPriceVal !== undefined && unitPriceVal >= 0 ? Math.round(unitPriceVal * 100) / 100 : null,
      ...(largeFormat && designerVal !== undefined && designerVal >= 0
        ? { designerUnitPrice: Math.round(designerVal * 100) / 100 }
        : {}),
      ...(largeFormat ? { material, length, breadth, dimensionUnit, areaSqft } : {}),
      ...(costVal !== undefined && costVal >= 0
        ? { costPrice: Math.round(costVal * 100) / 100 }
        : {}),
      taxRate: Math.max(0, taxVal),
      status,
    });
  });

  return { rows, errors };
}

/**
 * Resizes and compresses an uploaded image file to a clean square/portrait data URL
 * suitable for user profile avatars.
 */
export function compressImageToAvatarDataUrl(
  file: File,
  maxDimension = 400,
  quality = 0.84
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please select a valid image file (PNG, JPG, or WEBP).'));
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      reject(new Error('Image file is too large (max 10 MB).'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported or corrupted image file.'));
      img.onload = () => {
        const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const out = canvas.toDataURL('image/jpeg', quality);
        resolve(out);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
