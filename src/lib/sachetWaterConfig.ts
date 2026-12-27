import type {
  Business,
  ProductionCostSlice,
  UserRoleCode,
  WaterBatchStatus,
  WaterDeliveryStatus,
  WaterSettings,
} from '../types/ggap';

export function isSachetWaterBusiness(business?: Pick<Business, 'industry'> | null): boolean {
  return business?.industry === 'sachet_water';
}

/** Selling prices for Sachet Water can ONLY be set or edited by CEO or Business Manager */
export function canSetWaterSellingPrice(role?: UserRoleCode | string | null): boolean {
  return role === 'ceo' || role === 'business_manager';
}

export const WATER_DEFAULT_PRODUCT = {
  name: '500ml Sachet Drinking Water',
  sachetSizeMl: 500,
  sachetsPerBag: 30,
};

export const WATER_BATCH_STATUSES: Array<{ key: WaterBatchStatus; label: string; tone: string }> = [
  { key: 'planned', label: 'Planned', tone: 'text-slate-600 dark:text-slate-300' },
  { key: 'in_progress', label: 'In Progress', tone: 'text-blue-600 dark:text-sky-400' },
  { key: 'paused', label: 'Paused', tone: 'text-amber-600 dark:text-amber-400' },
  { key: 'completed', label: 'Completed', tone: 'text-indigo-600 dark:text-indigo-400' },
  { key: 'quality_inspection', label: 'Quality Inspection', tone: 'text-cyan-600 dark:text-cyan-400' },
  { key: 'approved', label: 'Approved', tone: 'text-emerald-700 dark:text-emerald-400' },
  { key: 'rejected', label: 'Rejected', tone: 'text-rose-600 dark:text-rose-400' },
];

export const WATER_DELIVERY_STATUSES: Array<{ key: WaterDeliveryStatus; label: string; tone: string }> = [
  { key: 'pending', label: 'Pending', tone: 'text-slate-600 dark:text-slate-300' },
  { key: 'ready_for_dispatch', label: 'Ready for Dispatch', tone: 'text-indigo-600 dark:text-indigo-400' },
  { key: 'dispatched', label: 'Dispatched', tone: 'text-blue-600 dark:text-sky-400' },
  { key: 'in_transit', label: 'In Transit', tone: 'text-cyan-600 dark:text-cyan-400' },
  { key: 'delivered', label: 'Delivered', tone: 'text-emerald-700 dark:text-emerald-400' },
  { key: 'partially_delivered', label: 'Partially Delivered', tone: 'text-amber-600 dark:text-amber-400' },
  { key: 'returned', label: 'Returned', tone: 'text-rose-600 dark:text-rose-400' },
  { key: 'cancelled', label: 'Cancelled', tone: 'text-slate-500 dark:text-slate-400' },
];

export const WATER_SALES_CHANNELS = [
  'Factory-Gate Sales',
  'Wholesale Sales',
  'Distributor Sales',
  'Retailer Sales',
  'Institutional Sales',
  'Direct Customer Orders',
] as const;

export const WATER_CUSTOMER_CATEGORIES = [
  'Retailer',
  'Wholesaler',
  'Distributor',
  'School',
  'Church',
  'Restaurant',
  'Event Organiser',
  'Individual',
  'Corporate Customer',
] as const;

export const WATER_INVENTORY_CATEGORIES = [
  'Sachet Packaging Film',
  'Outer Packaging Materials',
  'Water Treatment Chemicals',
  'Water Filters',
  'UV System Consumables',
  'Cleaning & Sanitation Materials',
  'Machine Spare Parts',
  'Other Production Materials',
] as const;

export const WATER_EXPENSE_CATEGORIES = [
  'Electricity',
  'Fuel',
  'Water Treatment Chemicals',
  'Packaging Materials',
  'Machine Repairs',
  'Staff Salaries',
  'Transport',
  'Vehicle Maintenance',
  'Rent',
  'Internet & Communication',
  'Cleaning Materials',
  'Regulatory Fees',
  'Marketing',
  'Office Expenses',
  'Other Expenses',
] as const;

export const WATER_EQUIPMENT_TYPES = [
  'Sachet Packaging Machine',
  'RO Plant',
  'UV Steriliser',
  'Water Pumps',
  'Generator',
  'Delivery Vehicles / Tricycles',
  'Other Equipment',
] as const;

export const WATER_OPERATING_COST_PRESET: ProductionCostSlice[] = [
  { name: 'Sachet Film & Outer Packaging', percent: 38 },
  { name: 'Electricity & Generator Fuel', percent: 18 },
  { name: 'Water Treatment & Filters', percent: 8 },
  { name: 'Direct Production Labour', percent: 14 },
  { name: 'Machine Maintenance & Spares', percent: 6 },
  { name: 'Delivery & Distribution Fuel', percent: 8 },
  { name: 'Sanitation, Lab & Regulatory', percent: 4 },
  { name: 'Admin & Overheads', percent: 4 },
];

export function buildDefaultWaterSettings(businessId: string): WaterSettings {
  return {
    businessId,
    defaultProductName: WATER_DEFAULT_PRODUCT.name,
    defaultSachetSizeMl: WATER_DEFAULT_PRODUCT.sachetSizeMl,
    defaultSachetsPerBag: WATER_DEFAULT_PRODUCT.sachetsPerBag,
    dailyProductionTargetBags: 300,
    shifts: ['Morning Shift', 'Afternoon Shift', 'Night Shift'],
    lowStockAlertsEnabled: true,
    qcLimits: {},
  };
}
