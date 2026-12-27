import type { Business, ProductionCostSlice } from '../types/ggap';
import type { StarterStockPreset } from './coldStoreConfig';

export function isWarehouseBusiness(business?: Pick<Business, 'industry'> | null): boolean {
  return business?.industry === 'construction_warehouse';
}

export const WAREHOUSE_ORDER_STAGES = [
  { key: 'Order Confirmed', label: 'Order Confirmed', desc: 'Invoice / LPO approved' },
  { key: 'Picking from Yard', label: 'Picking', desc: 'Materials pulled from bays' },
  { key: 'Loaded / Gate Pass', label: 'Loaded', desc: 'Counted on truck & gate pass issued' },
  { key: 'In Transit to Site', label: 'In Transit', desc: 'Tipper / flatbed en route' },
  { key: 'Delivered & Signed', label: 'Delivered', desc: 'Waybill signed at site' },
] as const;

export type WarehouseOrderStage = (typeof WAREHOUSE_ORDER_STAGES)[number]['key'];

export const WAREHOUSE_CUSTOMER_TYPES = [
  'Building Contractor',
  'Real Estate Developer',
  'Hardware Retail Shop',
  'Mason / Foreman / Artisan',
  'Corporate / Institutional',
  'Walk-in Home Builder',
] as const;

export const WAREHOUSE_EXPENSE_CATEGORIES = [
  'Loading & Offloading Wages',
  'Delivery Truck Fuel & Diesel',
  'Weighbridge & Road Tolls',
  'Forklift Fuel & Servicing',
  'Timber / Pallet & Strapping',
  'Yard Rent & Ground Rates',
  'Security & Gate Watchmen',
  'Electricity & Yard Lighting',
  'Truck / Crane Repairs',
  'Site Return / Breakage Refund',
  'Office & Waybill Printing',
  'Owner Cashout / Drawing',
  'Miscellaneous',
] as const;

export interface WarehouseCashoutType {
  key: string;
  label: string;
  defaultCategory: string;
  desc: string;
}

export const WAREHOUSE_CASHOUT_TYPES: WarehouseCashoutType[] = [
  {
    key: 'loader_wages',
    label: 'Loader / Gang Wages',
    defaultCategory: 'Loading & Offloading Wages',
    desc: 'Daily cash payout for cement & iron rod loaders',
  },
  {
    key: 'truck_fuel',
    label: 'Truck / Tipper Fuel',
    defaultCategory: 'Delivery Truck Fuel & Diesel',
    desc: 'Diesel and dispatch float for site delivery trucks',
  },
  {
    key: 'weighbridge',
    label: 'Weighbridge & Tolls',
    defaultCategory: 'Weighbridge & Road Tolls',
    desc: 'Scale tickets, council levies, and road tolls',
  },
  {
    key: 'forklift',
    label: 'Forklift / Yard Gear',
    defaultCategory: 'Forklift Fuel & Servicing',
    desc: 'Forklift diesel, hydraulic oil, or pallet jack repair',
  },
  {
    key: 'return_refund',
    label: 'Return / Breakage Refund',
    defaultCategory: 'Site Return / Breakage Refund',
    desc: 'Refund for burst cement bags, chipped tiles, or excess returns',
  },
  {
    key: 'security_yard',
    label: 'Security & Yard Upkeep',
    defaultCategory: 'Security & Gate Watchmen',
    desc: 'Gate lights, padlocks, watchmen allowance, or cleaning',
  },
  {
    key: 'petty_cash',
    label: 'Waybills & Petty Cash',
    defaultCategory: 'Office & Waybill Printing',
    desc: 'Gate pass books, ropes, tarpaulins, or office consumables',
  },
  {
    key: 'owner_drawing',
    label: 'Owner Cashout / Drawing',
    defaultCategory: 'Owner Cashout / Drawing',
    desc: 'Director withdrawal recorded against warehouse balance',
  },
];

export const WAREHOUSE_OPERATING_COST_PRESET: ProductionCostSlice[] = [
  { name: 'Bulk Material Purchases (Mill/Quarry)', percent: 68 },
  { name: 'Truck Haulage & Delivery Fuel', percent: 8 },
  { name: 'Loading & Offloading Labour', percent: 5 },
  { name: 'Yard Rent & Storage Overhead', percent: 5 },
  { name: 'Forklift & Equipment Maintenance', percent: 3 },
  { name: 'Security, Gate & Utilities', percent: 3 },
  { name: 'Breakage & Shrinkage Allowance', percent: 3 },
  { name: 'Admin, Waybills & Tax Reserve', percent: 5 },
];

export const WAREHOUSE_STARTER_STOCK: StarterStockPreset[] = [
  { sku: 'WH-CEM-325', name: 'Portland Cement 32.5R (50kg Bag) [Bay A1]', unit: 'bag', reorderLevel: 150, unitCost: 82 },
  { sku: 'WH-CEM-425', name: 'Portland Cement 42.5N (50kg Bag) [Bay A2]', unit: 'bag', reorderLevel: 100, unitCost: 94 },
  { sku: 'WH-ROD-12M', name: 'Iron Rod 12mm High-Tensile (Length) [Rack R1]', unit: 'length', reorderLevel: 120, unitCost: 68 },
  { sku: 'WH-ROD-16M', name: 'Iron Rod 16mm High-Tensile (Length) [Rack R2]', unit: 'length', reorderLevel: 80, unitCost: 118 },
  { sku: 'WH-ROD-10M', name: 'Iron Rod 10mm Mild Steel (Length) [Rack R3]', unit: 'length', reorderLevel: 100, unitCost: 48 },
  { sku: 'WH-BND-WIR', name: 'Binding Wire (Roll) [Shelf B1]', unit: 'roll', reorderLevel: 25, unitCost: 95 },
  { sku: 'WH-PLY-18M', name: 'Marine Plywood 18mm (Sheet) [Bay P1]', unit: 'sheet', reorderLevel: 30, unitCost: 265 },
  { sku: 'WH-RFG-ALU', name: 'Aluzinc Roofing Sheet 0.45mm [Bay R4]', unit: 'sheet', reorderLevel: 50, unitCost: 92 },
  { sku: 'WH-TIL-60X', name: 'Porcelain Floor Tiles 60x60cm (Box) [Bay T1]', unit: 'box', reorderLevel: 40, unitCost: 135 },
  { sku: 'WH-PVC-4IN', name: 'PVC Drainage Pipe 4-inch (Length) [Rack P2]', unit: 'length', reorderLevel: 40, unitCost: 72 },
  { sku: 'WH-PNT-20L', name: 'Emulsion Acrylic Paint (20L Bucket) [Bay C1]', unit: 'bucket', reorderLevel: 20, unitCost: 340 },
  { sku: 'WH-BLK-6IN', name: 'Hollow Concrete Blocks 6-inch [Yard Y2]', unit: 'block', reorderLevel: 400, unitCost: 9.5 },
  { sku: 'WH-NAL-4IN', name: 'Wire Nails 4-inch (Box) [Shelf B2]', unit: 'box', reorderLevel: 20, unitCost: 110 },
];

export const WAREHOUSE_CLAIM_REASONS = [
  'Burst / Wet Cement Bags',
  'Short Count on Delivery',
  'Chipped / Cracked Tiles',
  'Bent / Wrong Gauge Iron Rods',
  'Damaged Roofing Sheets',
  'Excess Material Return from Site',
] as const;

export const WAREHOUSE_EQUIPMENT_TYPES = [
  'Forklift (Diesel / Electric)',
  'Delivery Tipper / Flatbed Truck',
  'Hiab / Crane Truck',
  'Weighbridge / Platform Scale',
  'Pallet Jack / Hand Trolley',
  'Storage Bay / Racking Structure',
] as const;

export function warehouseStageTone(stage?: string): string {
  const s = (stage || '').toLowerCase();
  if (s.includes('delivered') || s.includes('signed')) return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30';
  if (s.includes('transit')) return 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30';
  if (s.includes('load') || s.includes('gate')) return 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30';
  if (s.includes('pick')) return 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30';
  return 'bg-muted text-foreground border-border';
}
