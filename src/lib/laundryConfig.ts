import type { Business } from '../types/ggap';

export function isLaundryBusiness(business?: Business | null): boolean {
  return business?.industry === 'laundry';
}

export const LAUNDRY_SERVICE_CATEGORIES = [
  'Wash & Fold',
  'Wash & Iron',
  'Dry Cleaning',
  'Ironing Only',
  'Bedding & Household',
  'Special & Delicate Care',
  'Express / Same-Day',
  'Stain Treatment & Extras',
  'Retail & Detergents',
] as const;

export const LAUNDRY_UNITS = [
  'piece',
  'kg',
  'load',
  'suit',
  'pair',
  'set',
  'bundle',
  'item',
  'bottle',
  'pack',
] as const;

export const LAUNDRY_CUSTOMER_TYPES = [
  'Walk-In',
  'Regular Household',
  'Corporate / Office',
  'Hotel / Guesthouse',
  'School / Hostel',
  'Hospital / Clinic',
  'VIP / Subscription',
] as const;

export const LAUNDRY_SUPPLIER_CATEGORIES = [
  'Detergents & Chemicals',
  'Packaging & Hangers',
  'Machines & Spare Parts',
  'Utilities & Water',
  'Fuel & Delivery',
  'Safety & Cleaning Gear',
  'Other',
] as const;

export const LAUNDRY_ORDER_STATUSES = [
  'Received / Tagged',
  'Sorting & Inspection',
  'Washing',
  'Drying',
  'Ironing & Pressing',
  'Quality Check',
  'Ready for Pickup',
  'Out for Delivery',
  'Collected / Delivered',
] as const;

export const LAUNDRY_CARE_TAGS = [
  'Stain Removal',
  'Separate Colors',
  'Light Starch',
  'Heavy Starch',
  'Fabric Softener',
  'Delicate / Hand Wash',
  'Hang on Hanger',
  'Fold & Pack',
  'Express Same-Day',
  'Home Delivery',
] as const;

export interface LaundryStarterItem {
  code: string;
  name: string;
  category: string;
  kind: 'service' | 'product';
  unit: string;
  unitPrice: number;
  costPrice: number;
}

export const LAUNDRY_STARTER_CATALOG: LaundryStarterItem[] = [
  { code: 'WF-KG', name: 'Wash & Fold (Everyday Clothes)', category: 'Wash & Fold', kind: 'service', unit: 'kg', unitPrice: 18, costPrice: 6 },
  { code: 'WF-LD', name: 'Wash & Fold (Standard Load 7kg)', category: 'Wash & Fold', kind: 'service', unit: 'load', unitPrice: 95, costPrice: 32 },
  { code: 'WI-SH', name: 'Shirt / Blouse — Wash & Iron', category: 'Wash & Iron', kind: 'service', unit: 'piece', unitPrice: 12, costPrice: 4 },
  { code: 'WI-TR', name: 'Trousers / Skirt — Wash & Iron', category: 'Wash & Iron', kind: 'service', unit: 'piece', unitPrice: 15, costPrice: 5 },
  { code: 'WI-KA', name: 'Kaftan / Native Wear — Wash & Iron', category: 'Wash & Iron', kind: 'service', unit: 'set', unitPrice: 30, costPrice: 10 },
  { code: 'WI-DR', name: 'Dress / Gown — Wash & Iron', category: 'Wash & Iron', kind: 'service', unit: 'piece', unitPrice: 25, costPrice: 8 },
  { code: 'DC-SU2', name: '2-Piece Suit — Dry Clean', category: 'Dry Cleaning', kind: 'service', unit: 'suit', unitPrice: 70, costPrice: 22 },
  { code: 'DC-SU3', name: '3-Piece Suit — Dry Clean', category: 'Dry Cleaning', kind: 'service', unit: 'suit', unitPrice: 90, costPrice: 28 },
  { code: 'DC-BZ', name: 'Blazer / Jacket — Dry Clean', category: 'Dry Cleaning', kind: 'service', unit: 'piece', unitPrice: 45, costPrice: 14 },
  { code: 'DC-WG', name: 'Wedding / Evening Gown — Dry Clean', category: 'Dry Cleaning', kind: 'service', unit: 'piece', unitPrice: 180, costPrice: 55 },
  { code: 'IR-SH', name: 'Shirt — Pressing / Ironing Only', category: 'Ironing Only', kind: 'service', unit: 'piece', unitPrice: 7, costPrice: 2 },
  { code: 'IR-TR', name: 'Trousers — Pressing / Ironing Only', category: 'Ironing Only', kind: 'service', unit: 'piece', unitPrice: 8, costPrice: 2.5 },
  { code: 'IR-KA', name: 'Kaftan / Agbada — Pressing Only', category: 'Ironing Only', kind: 'service', unit: 'set', unitPrice: 18, costPrice: 5 },
  { code: 'BD-DUV', name: 'Duvet / Comforter (Queen / King)', category: 'Bedding & Household', kind: 'service', unit: 'piece', unitPrice: 85, costPrice: 26 },
  { code: 'BD-SHT', name: 'Bed Sheet & Pillowcase Set', category: 'Bedding & Household', kind: 'service', unit: 'set', unitPrice: 35, costPrice: 11 },
  { code: 'BD-CRT', name: 'Curtains (per Panel)', category: 'Bedding & Household', kind: 'service', unit: 'piece', unitPrice: 25, costPrice: 8 },
  { code: 'BD-TWL', name: 'Bath Towel', category: 'Bedding & Household', kind: 'service', unit: 'piece', unitPrice: 12, costPrice: 3.5 },
  { code: 'SP-KNT', name: 'Kente / Traditional Cloth Care', category: 'Special & Delicate Care', kind: 'service', unit: 'piece', unitPrice: 65, costPrice: 20 },
  { code: 'SP-SNK', name: 'Sneaker / Shoe Cleaning', category: 'Special & Delicate Care', kind: 'service', unit: 'pair', unitPrice: 45, costPrice: 14 },
  { code: 'EX-SD', name: 'Express Same-Day Surcharge (per Order)', category: 'Express / Same-Day', kind: 'service', unit: 'item', unitPrice: 30, costPrice: 8 },
  { code: 'ST-HV', name: 'Heavy Stain Treatment', category: 'Stain Treatment & Extras', kind: 'service', unit: 'piece', unitPrice: 15, costPrice: 4 },
  { code: 'ST-SC', name: 'Collar Starch Finish', category: 'Stain Treatment & Extras', kind: 'service', unit: 'piece', unitPrice: 5, costPrice: 1 },
  { code: 'DL-PK', name: 'Pickup & Delivery Fee (Town)', category: 'Stain Treatment & Extras', kind: 'service', unit: 'item', unitPrice: 25, costPrice: 10 },
];

export const LAUNDRY_SMS_TEMPLATES = [
  {
    key: 'ready',
    label: 'Ready for Pickup',
    text: 'Hello {name}, your laundry order is clean, pressed, and ready for pickup at {business}. Thank you for choosing us!',
  },
  {
    key: 'received',
    label: 'Order Received / Tagged',
    text: 'Hello {name}, we have received and tagged your laundry items at {business}. We will notify you as soon as your order is ready.',
  },
  {
    key: 'delivery',
    label: 'Out for Delivery',
    text: 'Hello {name}, your fresh laundry order from {business} is on the way for delivery. Please keep your phone reachable.',
  },
  {
    key: 'reminder',
    label: 'Uncollected / Payment Reminder',
    text: 'Hello {name}, friendly reminder that your laundry order at {business} is ready for collection/payment. We look forward to seeing you.',
  },
  {
    key: 'promo',
    label: 'Thank You / Come Again',
    text: 'Hello {name}, thank you for trusting {business} with your garments! Enjoy fresh Wash & Iron, Dry Cleaning, and Same-Day Express service anytime.',
  },
];

export function statusBadgeTone(status?: string): string {
  const s = String(status || '').toLowerCase();
  if (s.includes('ready')) return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30';
  if (s.includes('collected') || s.includes('delivered')) return 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-400/30';
  if (s.includes('washing') || s.includes('drying') || s.includes('ironing')) return 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30';
  if (s.includes('out for delivery')) return 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30';
  if (s.includes('quality')) return 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/30';
  return 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30';
}

export interface LaundryStarterStockItem {
  sku: string;
  name: string;
  unit: string;
  reorderLevel: number;
  unitCost: number;
}

export const LAUNDRY_STARTER_STOCK: LaundryStarterStockItem[] = [
  { sku: 'LND-DET-P', name: 'Detergent Powder (Bulk Sack)', unit: 'kg', reorderLevel: 10, unitCost: 38 },
  { sku: 'LND-DET-L', name: 'Liquid Laundry Detergent', unit: 'litre', reorderLevel: 10, unitCost: 32 },
  { sku: 'LND-BLC-C', name: 'Color-Safe Bleach', unit: 'litre', reorderLevel: 5, unitCost: 26 },
  { sku: 'LND-SFT', name: 'Fabric Softener / Conditioner', unit: 'litre', reorderLevel: 8, unitCost: 30 },
  { sku: 'LND-STR', name: 'Spray Starch (Crisp Finish)', unit: 'bottle', reorderLevel: 6, unitCost: 22 },
  { sku: 'LND-STN', name: 'Heavy-Duty Stain Remover', unit: 'bottle', reorderLevel: 4, unitCost: 35 },
  { sku: 'LND-HNG-W', name: 'Wire Clothes Hangers', unit: 'pack', reorderLevel: 5, unitCost: 45 },
  { sku: 'LND-HNG-P', name: 'Heavy Plastic Suit Hangers', unit: 'piece', reorderLevel: 25, unitCost: 4.5 },
  { sku: 'LND-BAG-G', name: 'Clear Garment Polybags (Roll)', unit: 'roll', reorderLevel: 3, unitCost: 85 },
  { sku: 'LND-TAG-R', name: 'Waterproof Garment Tag Roll', unit: 'roll', reorderLevel: 4, unitCost: 28 },
  { sku: 'LND-SCK', name: 'Heavy-Duty Laundry Sacks / Bags', unit: 'piece', reorderLevel: 10, unitCost: 18 },
  { sku: 'LND-PRS-C', name: 'Steam Ironing / Press Pad Cover', unit: 'piece', reorderLevel: 2, unitCost: 95 },
  { sku: 'LND-CLN', name: 'Drum Descaler & Machine Cleaner', unit: 'bottle', reorderLevel: 3, unitCost: 40 },
  { sku: 'LND-GLV', name: 'Sorting Gloves & Aprons', unit: 'pair', reorderLevel: 4, unitCost: 15 },
];

export const LAUNDRY_EXPENSE_CATEGORIES = [
  'Detergents & Chemicals',
  'Packaging & Hangers',
  'Water & Borehole',
  'Electricity & Power',
  'Gas / Fuel / Generator',
  'Pickup & Delivery Fuel',
  'Washer & Dryer Maintenance',
  'Rent & Premises',
  'Salaries & Wages',
  'Staff Welfare & Meals',
  'Bank & MoMo Charges',
  'Taxes & Levies',
  'Marketing & Ads',
  'Other',
];

export const LAUNDRY_OPERATING_COST_PRESET = [
  { name: 'Detergents, bleach & softeners', percent: 22 },
  { name: 'Water & electricity', percent: 20 },
  { name: 'Washing & pressing staff labour', percent: 30 },
  { name: 'Hangers, polybags & garment tags', percent: 8 },
  { name: 'Machine servicing & spare parts', percent: 8 },
  { name: 'Pickup & delivery fuel', percent: 7 },
  { name: 'Rent & shop upkeep', percent: 5 },
];

export interface LaundryCashoutType {
  key: string;
  label: string;
  expenseCategory: string;
  hint: string;
}

export const LAUNDRY_CASHOUT_TYPES: LaundryCashoutType[] = [
  {
    key: 'owner_drawing',
    label: 'Owner Cashout / Drawing',
    expenseCategory: 'Other',
    hint: 'Cash taken out by business owner',
  },
  {
    key: 'customer_refund',
    label: 'Customer Refund / Claim',
    expenseCategory: 'Other',
    hint: 'Garment damage, lost item, or cancelled wash refund',
  },
  {
    key: 'rider_payout',
    label: 'Rider / Delivery Payout',
    expenseCategory: 'Pickup & Delivery Fuel',
    hint: 'Dispatch rider fee, okada, or delivery fuel',
  },
  {
    key: 'staff_advance',
    label: 'Staff Advance / Tip',
    expenseCategory: 'Staff Welfare & Meals',
    hint: 'Emergency advance, transport, or lunch cashout',
  },
  {
    key: 'detergent_run',
    label: 'Detergent & Water Run',
    expenseCategory: 'Detergents & Chemicals',
    hint: 'Urgent soap, bleach, softener, or water cash buy',
  },
  {
    key: 'fuel_gas',
    label: 'Generator / Fuel / Gas',
    expenseCategory: 'Gas / Fuel / Generator',
    hint: 'Generator fuel, gas cylinder, or power top-up',
  },
  {
    key: 'machine_repair',
    label: 'Machine Repair / Part',
    expenseCategory: 'Washer & Dryer Maintenance',
    hint: 'Technician callout, belt, seal, or iron repair',
  },
  {
    key: 'petty_cash',
    label: 'Shop Petty Cash',
    expenseCategory: 'Other',
    hint: 'Small daily counter cashout',
  },
];


