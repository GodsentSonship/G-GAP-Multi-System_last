import type { Business, ProductionCostSlice } from '../types/ggap';

export function isColdStoreBusiness(business?: Pick<Business, 'industry'> | null): boolean {
  return business?.industry === 'cold_store';
}

export const COLD_STORE_ORDER_STAGES = [
  { key: 'Order Taken', label: 'Order Taken', desc: 'Invoice / ticket logged' },
  { key: 'Weighing & Packing', label: 'Weighing & Packing', desc: 'Cartons pulled & weighed' },
  { key: 'Cold Hold / Ready', label: 'Cold Hold / Ready', desc: 'Packed in chilled bay' },
  { key: 'Loading / Dispatched', label: 'Dispatched', desc: 'On insulated van / tricycle' },
  { key: 'Delivered / Collected', label: 'Collected / Delivered', desc: 'Signed off by buyer' },
] as const;

export type ColdStoreOrderStage = (typeof COLD_STORE_ORDER_STAGES)[number]['key'];

export const COLD_STORE_CUSTOMER_TYPES = [
  'Wholesale Market Buyer',
  'Supermarket / Minimart',
  'Restaurant / Hotel',
  'Chop Bar / Food Vendor',
  'Distributor / Agent',
  'Walk-in Retail',
] as const;

export const COLD_STORE_EXPENSE_CATEGORIES = [
  'ECG Power & Prepaid Electricity',
  'Generator Diesel & Oil',
  'Compressor & Cooling Repairs',
  'Refrigerant Gas / Servicing',
  'Ice Blocks & Salt',
  'Packaging Bags & Cartons',
  'Offloading / Labour Wages',
  'Delivery Van Fuel & Tolls',
  'Sanitation & Disinfectants',
  'Shop Rent & Rates',
  'Security & Night Watch',
  'Owner Cashout / Drawing',
  'Miscellaneous',
] as const;

export interface ColdStoreCashoutType {
  key: string;
  label: string;
  defaultCategory: string;
  desc: string;
}

export const COLD_STORE_CASHOUT_TYPES: ColdStoreCashoutType[] = [
  {
    key: 'power_ecg',
    label: 'ECG / Power Top-Up',
    defaultCategory: 'ECG Power & Prepaid Electricity',
    desc: 'Prepaid meter units to keep cold rooms running',
  },
  {
    key: 'gen_diesel',
    label: 'Generator Diesel',
    defaultCategory: 'Generator Diesel & Oil',
    desc: 'Backup generator diesel & oil during power cuts',
  },
  {
    key: 'offloading',
    label: 'Offloading Labour',
    defaultCategory: 'Offloading / Labour Wages',
    desc: 'Container/truck offloading crew daily cash wages',
  },
  {
    key: 'van_fuel',
    label: 'Delivery Van / Rider',
    defaultCategory: 'Delivery Van Fuel & Tolls',
    desc: 'Fuel, road tolls, or tricycle payout for drops',
  },
  {
    key: 'spoilage_refund',
    label: 'Buyer Refund / Claim',
    defaultCategory: 'Miscellaneous',
    desc: 'Refund for thawed, underweight, or damaged cartons',
  },
  {
    key: 'cooling_repair',
    label: 'Compressor / Gas Repair',
    defaultCategory: 'Compressor & Cooling Repairs',
    desc: 'Technician callout, fan motor, or refrigerant gas',
  },
  {
    key: 'packaging',
    label: 'Bags, Ice & Petty Cash',
    defaultCategory: 'Packaging Bags & Cartons',
    desc: 'Carry bags, crates, ice blocks, or cleaning supplies',
  },
  {
    key: 'owner_drawing',
    label: 'Owner Cashout / Drawing',
    defaultCategory: 'Owner Cashout / Drawing',
    desc: 'Director withdrawal recorded against shop balance',
  },
];

export const COLD_STORE_OPERATING_COST_PRESET: ProductionCostSlice[] = [
  { name: 'Wholesale Stock Purchases', percent: 62 },
  { name: 'ECG Electricity & Cold Power', percent: 11 },
  { name: 'Generator Diesel & Servicing', percent: 6 },
  { name: 'Offloading & Warehouse Wages', percent: 5 },
  { name: 'Compressor & Cooling Maintenance', percent: 4 },
  { name: 'Delivery & Cold Transport', percent: 3 },
  { name: 'Packaging, Ice & Sanitation', percent: 2 },
  { name: 'Rent, Security & Tax Reserve', percent: 4 },
  { name: 'Spoilage Allowance', percent: 3 },
];

export interface StarterStockPreset {
  sku: string;
  name: string;
  unit: string;
  reorderLevel: number;
  unitCost: number;
}

export const COLD_STORE_STARTER_STOCK: StarterStockPreset[] = [
  { sku: 'CS-CHK-10K', name: 'Frozen Chicken Thighs (10kg Carton)', unit: 'carton', reorderLevel: 25, unitCost: 340 },
  { sku: 'CS-CHK-WNG', name: 'Frozen Chicken Wings (10kg Carton)', unit: 'carton', reorderLevel: 15, unitCost: 365 },
  { sku: 'CS-CHK-GLZ', name: 'Frozen Chicken Gizzard (10kg Carton)', unit: 'carton', reorderLevel: 15, unitCost: 295 },
  { sku: 'CS-FSH-MKR', name: 'Atlantic Mackerel / Saba (20kg Carton)', unit: 'carton', reorderLevel: 20, unitCost: 480 },
  { sku: 'CS-FSH-HKE', name: 'Frozen Hake Fish (20kg Carton)', unit: 'carton', reorderLevel: 15, unitCost: 420 },
  { sku: 'CS-FSH-TLP', name: 'Whole Tilapia Box (10kg)', unit: 'box', reorderLevel: 12, unitCost: 390 },
  { sku: 'CS-BEF-20K', name: 'Frozen Beef Trim / Brisket (20kg)', unit: 'carton', reorderLevel: 10, unitCost: 780 },
  { sku: 'CS-PRK-20K', name: 'Frozen Pork Feet / Ribs (10kg)', unit: 'carton', reorderLevel: 10, unitCost: 320 },
  { sku: 'CS-SSG-5K', name: 'Chicken Sausages (Bulk 5kg)', unit: 'pack', reorderLevel: 20, unitCost: 145 },
  { sku: 'CS-FRY-2K5', name: 'French Fries / Potato Chips (2.5kg x 4)', unit: 'carton', reorderLevel: 10, unitCost: 210 },
  { sku: 'CS-ICE-BLK', name: 'Commercial Ice Blocks', unit: 'block', reorderLevel: 40, unitCost: 8 },
  { sku: 'CS-BAG-HVY', name: 'Heavy-Duty Cold Carry Bags (Bundle)', unit: 'bundle', reorderLevel: 15, unitCost: 45 },
];

export const COLD_STORE_ROOM_TYPES = [
  'Blast Freezer (-25°C to -18°C)',
  'Main Cold Room (-20°C to -15°C)',
  'Chiller Room (0°C to +4°C)',
  'Display Freezer (-18°C)',
  'Ice Block Room (-12°C)',
  'Backup Generator',
] as const;

export const COLD_STORE_CLAIM_REASONS = [
  'Thawed / Soft Carton',
  'Short Weight / Missing Pieces',
  'Damaged / Wet Carton',
  'Expired / Near-Expiry Batch',
  'Wrong Cut / Species Delivered',
  'Storage Temperature Breach',
] as const;

export function coldStoreStageTone(stage?: string): string {
  const s = (stage || '').toLowerCase();
  if (s.includes('collected') || s.includes('delivered')) return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30';
  if (s.includes('dispatch') || s.includes('load')) return 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30';
  if (s.includes('ready') || s.includes('hold')) return 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30';
  if (s.includes('weigh') || s.includes('pack')) return 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30';
  return 'bg-muted text-foreground border-border';
}
