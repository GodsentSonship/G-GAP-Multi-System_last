import type {
  Business,
  IndustryKey,
  ProductionCostCategory,
  ProductionCostSlice,
} from '../types/ggap';

export const SALARY_RESERVE_EXTRA_PERCENT = 5;

export interface ProductionCostCategoryMeta {
  key: ProductionCostCategory;
  label: string;
  shortLabel: string;
  description: string;
  colorClass: string;
  barClass: string;
}

export const PRODUCTION_COST_CATEGORIES: ProductionCostCategoryMeta[] = [
  {
    key: 'materials',
    label: 'Raw Materials & Consumables',
    shortLabel: 'Materials',
    description: 'Substrates, paper, flexy/SAV, inks, toners, plates, chemicals, film, detergents, or wholesale stock.',
    colorClass: 'text-emerald-700 dark:text-emerald-400',
    barClass: 'bg-emerald-600',
  },
  {
    key: 'labour',
    label: 'Direct & Production Labour',
    shortLabel: 'Labour',
    description: 'Operators, designers/pre-press, finishing staff, shift wages, overtime, supervisors, and SSNIT/statutory costs.',
    colorClass: 'text-blue-700 dark:text-blue-400',
    barClass: 'bg-blue-600',
  },
  {
    key: 'utilities',
    label: 'Power, Water & Fuel',
    shortLabel: 'Utilities',
    description: 'ECG electricity, generator diesel/fuel, gas/steam, and municipal or borehole water.',
    colorClass: 'text-amber-700 dark:text-amber-400',
    barClass: 'bg-amber-500',
  },
  {
    key: 'equipment',
    label: 'Machinery, Maintenance & Depreciation',
    shortLabel: 'Equipment',
    description: 'Servicing, spare parts, print heads, calibration, repairs, depreciation, and production software licenses.',
    colorClass: 'text-violet-700 dark:text-violet-400',
    barClass: 'bg-violet-600',
  },
  {
    key: 'packaging',
    label: 'Finishing, Binding & Packaging',
    shortLabel: 'Packaging',
    description: 'Lamination, eyelets, mounting, binding, cartons, polybags, pallets, hangers, shrink wrap, and labels.',
    colorClass: 'text-cyan-700 dark:text-cyan-400',
    barClass: 'bg-cyan-600',
  },
  {
    key: 'waste_qa',
    label: 'Wastage, Spoilage & Quality Control',
    shortLabel: 'Waste & QA',
    description: 'Test prints, misprints, ink purges, rejected batches, rework, lab tests, sanitation, and PPE.',
    colorClass: 'text-rose-700 dark:text-rose-400',
    barClass: 'bg-rose-500',
  },
  {
    key: 'logistics',
    label: 'Delivery, Haulage & Dispatch',
    shortLabel: 'Logistics',
    description: 'Delivery fuel, rider/dispatch fees, waybills, loading/offloading, and fleet upkeep.',
    colorClass: 'text-orange-700 dark:text-orange-400',
    barClass: 'bg-orange-500',
  },
  {
    key: 'overhead',
    label: 'Workshop Overheads & Compliance',
    shortLabel: 'Overheads',
    description: 'Workshop rent, security, insurance, cleaning, internet, permits, and indirect production administration.',
    colorClass: 'text-slate-700 dark:text-slate-300',
    barClass: 'bg-slate-500',
  },
];

export const PRODUCTION_COST_CATEGORY_MAP = new Map<ProductionCostCategory, ProductionCostCategoryMeta>(
  PRODUCTION_COST_CATEGORIES.map((c) => [c.key, c])
);

export const PRINTING_PRODUCTION_COST_PRESET: ProductionCostSlice[] = [
  {
    name: 'Substrates & Print Stock (Flexy, SAV, Paper, Board)',
    percent: 24,
    category: 'materials',
    notes: 'Core media consumed per print job',
  },
  {
    name: 'Inks, Toners, Plates, Solvents & Chemicals',
    percent: 10,
    category: 'materials',
    notes: 'CMYK/eco-solvent inks, CTP plates, press chemicals',
  },
  {
    name: 'Direct Production Labour & Machine Operators',
    percent: 16,
    category: 'labour',
    notes: 'Press operators, large-format printers & production floor staff',
  },
  {
    name: 'Pre-press, Graphic Design & Finishing Wages',
    percent: 6,
    category: 'labour',
    notes: 'Artwork setup, colour checks, cutting, binding & quality staff',
  },
  {
    name: 'Electricity, Generator Fuel & Water',
    percent: 8,
    category: 'utilities',
    notes: 'ECG bills, backup diesel/petrol & water supply',
  },
  {
    name: 'Machine Maintenance, Spares & Depreciation',
    percent: 7,
    category: 'equipment',
    notes: 'Print heads, rollers, preventive servicing, RIP software & wear',
  },
  {
    name: 'Finishing, Lamination, Eyelets & Packaging',
    percent: 6,
    category: 'packaging',
    notes: 'Lamination film, binding coils, cartons, tape, wrap & labels',
  },
  {
    name: 'Wastage, Misprints, Rework & Quality Control',
    percent: 4,
    category: 'waste_qa',
    notes: 'Test sheets, ink purges, spoilage allowance & PPE/safety',
  },
  {
    name: 'Delivery, Dispatch & Haulage Fuel',
    percent: 4,
    category: 'logistics',
    notes: 'Inbound material haulage & customer job dispatch',
  },
  {
    name: 'Workshop Rent, Security, Insurance & Overheads',
    percent: 7,
    category: 'overhead',
    notes: 'Facility rent, security, internet, permits & indirect admin',
  },
];

export const COMPREHENSIVE_SACHET_WATER_PRESET: ProductionCostSlice[] = [
  { name: 'Sachet Film Rolls & Outer Packaging Bags', percent: 34, category: 'materials' },
  { name: 'Water Treatment Chemicals, Membranes & Filters', percent: 8, category: 'materials' },
  { name: 'Direct Production Operators & Bagging Labour', percent: 12, category: 'labour' },
  { name: 'Supervisors, Loaders & Shift Allowances', percent: 4, category: 'labour' },
  { name: 'Electricity, Generator Diesel & Borehole Pumping', percent: 16, category: 'utilities' },
  { name: 'Filling Machine Servicing, Spares & Depreciation', percent: 6, category: 'equipment' },
  { name: 'Cartons, Shrink Wrap & Sealing Tape', percent: 4, category: 'packaging' },
  { name: 'Burst Bags, Lab QA Testing, Sanitation & PPE', percent: 4, category: 'waste_qa' },
  { name: 'Tricycle / Truck Delivery Fuel & Distribution', percent: 8, category: 'logistics' },
  { name: 'Factory Rent, FDA/GSA Permits & Overheads', percent: 4, category: 'overhead' },
];

export const COMPREHENSIVE_LAUNDRY_PRESET: ProductionCostSlice[] = [
  { name: 'Detergents, Bleach, Stain Removers & Softeners', percent: 20, category: 'materials' },
  { name: 'Washing, Drying, Ironing & Pressing Labour', percent: 26, category: 'labour' },
  { name: 'Counter Intake, Sorting & Inspection Wages', percent: 6, category: 'labour' },
  { name: 'Water, ECG Electricity, Gas & Generator Fuel', percent: 18, category: 'utilities' },
  { name: 'Washer, Dryer & Steam Iron Maintenance / Depreciation', percent: 8, category: 'equipment' },
  { name: 'Hangers, Polybags, Garment Covers & Tags', percent: 7, category: 'packaging' },
  { name: 'Re-wash, Stain Rework & Sanitation Supplies', percent: 3, category: 'waste_qa' },
  { name: 'Pickup & Delivery Rider / Fuel', percent: 7, category: 'logistics' },
  { name: 'Shop Rent, Security, Insurance & Overheads', percent: 5, category: 'overhead' },
];

export const COMPREHENSIVE_COLD_STORE_PRESET: ProductionCostSlice[] = [
  { name: 'Wholesale Frozen Stock Purchases', percent: 58, category: 'materials' },
  { name: 'Offloading, Cold Room & Counter Staff Wages', percent: 7, category: 'labour' },
  { name: 'ECG Cold-Chain Electricity & Power', percent: 12, category: 'utilities' },
  { name: 'Generator Diesel & Backup Servicing', percent: 6, category: 'utilities' },
  { name: 'Compressor, Evaporator & Freezer Maintenance', percent: 4, category: 'equipment' },
  { name: 'Packaging, Ice Packs, Sacks & Labels', percent: 2, category: 'packaging' },
  { name: 'Spoilage, Thaw Loss & Cold-Room Sanitation', percent: 3, category: 'waste_qa' },
  { name: 'Delivery & Cold Transport Fuel', percent: 4, category: 'logistics' },
  { name: 'Rent, Security, Permits & Overheads', percent: 4, category: 'overhead' },
];

export const COMPREHENSIVE_WAREHOUSE_PRESET: ProductionCostSlice[] = [
  { name: 'Bulk Material Purchases (Mill / Quarry)', percent: 64, category: 'materials' },
  { name: 'Loading, Offloading & Yard Labour', percent: 7, category: 'labour' },
  { name: 'Electricity, Yard Lighting & Utilities', percent: 2, category: 'utilities' },
  { name: 'Forklift, Hoist & Equipment Maintenance', percent: 4, category: 'equipment' },
  { name: 'Strapping, Pallets, Tarps & Marking Labels', percent: 2, category: 'packaging' },
  { name: 'Breakage, Shrinkage & Safety PPE', percent: 3, category: 'waste_qa' },
  { name: 'Truck Haulage, Delivery Fuel & Waybills', percent: 10, category: 'logistics' },
  { name: 'Yard Rent, Security, Permits & Overheads', percent: 8, category: 'overhead' },
];

export function getComprehensivePresetForIndustry(industry?: IndustryKey): ProductionCostSlice[] {
  if (industry === 'sachet_water') return COMPREHENSIVE_SACHET_WATER_PRESET.map((s) => ({ ...s }));
  if (industry === 'laundry') return COMPREHENSIVE_LAUNDRY_PRESET.map((s) => ({ ...s }));
  if (industry === 'cold_store') return COMPREHENSIVE_COLD_STORE_PRESET.map((s) => ({ ...s }));
  if (industry === 'construction_warehouse') return COMPREHENSIVE_WAREHOUSE_PRESET.map((s) => ({ ...s }));
  return PRINTING_PRODUCTION_COST_PRESET.map((s) => ({ ...s }));
}

export function inferProductionCostCategory(slice: ProductionCostSlice): ProductionCostCategory {
  if (slice.category && PRODUCTION_COST_CATEGORY_MAP.has(slice.category)) {
    return slice.category;
  }
  const n = String(slice.name || '').toLowerCase();
  if (/labou?r|wage|salar|payroll|operator|pre-?press|staff|allowance|ssnit|supervisor|designer/.test(n)) {
    return 'labour';
  }
  if (/electric|ecg|power|water|diesel|fuel|generator|gas|steam|energy|utilit/.test(n)) {
    return 'utilities';
  }
  if (/machine|compressor|forklift|maint|servicing|spare|repair|deprec|calibrat|software|rip|equipment|print head/.test(n)) {
    return 'equipment';
  }
  if (/packag|carton|polybag|hanger|tag|box|lamination|eyelet|binding|shrink|pallet|tarp|wrap|tape/.test(n)) {
    return 'packaging';
  }
  if (/waste|spoil|misprint|rework|quality|qc|lab|sanit|ppe|safety|breakage|shrinkage|reject|burst|thaw/.test(n)) {
    return 'waste_qa';
  }
  if (/deliver|haulage|dispatch|transport|rider|truck|waybill|freight|logistic|offload.*fuel/.test(n)) {
    return 'logistics';
  }
  if (/rent|overhead|admin|security|insur|permit|fda|gsa|regulat|internet|telecom|office|tax/.test(n)) {
    return 'overhead';
  }
  return 'materials';
}

export function normalizeProductionCostSlices(slices: ProductionCostSlice[]): ProductionCostSlice[] {
  return (slices || []).map((s) => ({
    ...s,
    category: inferProductionCostCategory(s),
  }));
}

export function getProductionLabourPercent(business?: Pick<Business, 'productionCostBreakdown'> | null): number {
  const list = business?.productionCostBreakdown || [];
  const total = list.reduce((sum, slice) => {
    const cat = inferProductionCostCategory(slice);
    return cat === 'labour' ? sum + Math.max(0, Number(slice.percent || 0)) : sum;
  }, 0);
  return Math.round(Math.min(100, Math.max(0, total)) * 100) / 100;
}

export interface SalaryReserveCalculation {
  salesBase: number;
  labourPercent: number;
  extraPercent: number;
  totalPercent: number;
  labourAmount: number;
  extraAmount: number;
  totalAmount: number;
}

export function computeSalaryReserve(
  salesDeclared: number,
  business?: Pick<Business, 'productionCostBreakdown'> | null,
  extraPercent: number = SALARY_RESERVE_EXTRA_PERCENT
): SalaryReserveCalculation {
  const round2 = (n: number) => Math.round(n * 100) / 100;
  const salesBase = Math.max(0, round2(Number(salesDeclared || 0)));
  const labourPercent = getProductionLabourPercent(business);
  const safeExtra = Math.max(0, Math.min(100 - labourPercent, Number(extraPercent || 0)));
  const totalPercent = round2(Math.min(100, labourPercent + safeExtra));
  const labourAmount = round2(salesBase * (labourPercent / 100));
  const extraAmount = round2(salesBase * (safeExtra / 100));
  const totalAmount = Math.min(salesBase, round2(labourAmount + extraAmount));
  return {
    salesBase,
    labourPercent,
    extraPercent: round2(safeExtra),
    totalPercent,
    labourAmount,
    extraAmount,
    totalAmount,
  };
}
