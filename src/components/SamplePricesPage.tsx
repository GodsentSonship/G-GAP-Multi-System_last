import React, { useEffect, useMemo, useState } from 'react';
import {
  Calculator,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  MessageSquare,
  Plus,
  Printer,
  Search,
  Send,
  Tag,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api, extractBlacklistAlert } from '../lib/api';
import { findBlacklistedCustomerMatch, type BlacklistMatch } from '../lib/blacklist';
import {
  LARGE_FORMAT_CATEGORY,
  LARGE_FORMAT_SUBCATEGORIES,
  UI_CATALOG_CATEGORIES,
  calculateLargeFormatPricing,
  getBusinessSqftRates,
  getDisplayCatalogCategory,
  getEffectiveItemPrice,
  getLargeFormatSubCategory,
  getLargeFormatSubCategoryLabel,
  isLargeFormatCategory,
  matchesCategoryAndSubCategory,
  normalizeLargeFormatSubCategory,
  subCategoryToMaterial,
} from '../lib/catalog';
import { formatDate, formatDateTime, formatMoney, whatsappUrl } from '../lib/format';
import type {
  CatalogCategory,
  CatalogItem,
  DimensionUnit,
  LargeFormatMaterial,
  LargeFormatSubCategory,
  PriceSampleAddons,
  PriceSampleItem,
  PriceSampleList,
} from '../types/ggap';
import { BlacklistInlineWarning, BlacklistedCustomerModal } from './BlacklistedCustomerAlert';
import { CustomerSearchSelect } from './CustomerSearchSelect';
import { ConfirmDialog, EmptyState, StatusLabel } from './UiPrimitives';

interface DraftSampleLine extends PriceSampleItem {
  localKey: string;
  isCustom?: boolean;
  designerUnitPrice?: number;
}

interface AddonInputsState {
  labels: string;
  banner: string;
  sav: string;
  other: string;
}

const DESIGNER_ELIGIBLE_CATEGORIES: CatalogCategory[] = ['Large Format Printing'];
const DEFAULT_NON_DESIGNER_ADDONS: AddonInputsState = {
  labels: '20',
  banner: '20',
  sav: '20',
  other: '20',
};
const DEFAULT_DESIGNER_ADDONS: AddonInputsState = {
  labels: '0',
  banner: '0',
  sav: '0',
  other: '0',
};
const NON_DESIGNER_PRINTING_NOTE =
  "Prices listed are for printing only. A designer's fee will be charged and added to the price list to make up the full bill.";
const DESIGNER_DEFAULT_NOTE =
  'Prices above are sample designer estimates. Contact us to confirm final artwork, dimensions, or bulk discounts.';

function parseAddonAmount(raw: string | number | undefined): number {
  const num = Number(raw ?? 0);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100) / 100;
}

function toNumericAddons(addons: AddonInputsState): PriceSampleAddons {
  return {
    labels: parseAddonAmount(addons.labels),
    banner: parseAddonAmount(addons.banner),
    sav: parseAddonAmount(addons.sav),
    other: parseAddonAmount(addons.other),
  };
}

function getCategoryAddon(
  category: string | undefined,
  subCategory: LargeFormatSubCategory | string | undefined | null,
  addons: AddonInputsState,
  material?: string | null,
  name?: string | null
): number {
  if (isLargeFormatCategory(category)) {
    const resolved = normalizeLargeFormatSubCategory(subCategory, category, material, name);
    return parseAddonAmount(addons[resolved]);
  }
  return parseAddonAmount(addons.other);
}

function hasDesignerRate(item: CatalogItem): boolean {
  return (
    isLargeFormatCategory(item.category) ||
    (typeof item.designerUnitPrice === 'number' && !Number.isNaN(item.designerUnitPrice)) ||
    (typeof item.designerPricePerSqft === 'number' && !Number.isNaN(item.designerPricePerSqft))
  );
}

function getBaseSamplePrice(item: CatalogItem, pricingTier: 'standard' | 'designer'): number {
  if (pricingTier === 'designer') {
    const des = item.designerUnitPrice ?? item.designerPricePerSqft;
    if (typeof des === 'number' && !Number.isNaN(des) && des >= 0) {
      return des;
    }
    return getEffectiveItemPrice(item, 'designer');
  }
  return Number(item.unitPrice || 0);
}

function getTierSamplePrice(
  item: CatalogItem,
  pricingTier: 'standard' | 'designer',
  addons: AddonInputsState
): number {
  const base = getBaseSamplePrice(item, pricingTier);
  const addon = getCategoryAddon(item.category, item.subCategory, addons, item.material, item.name);
  return Math.round((base + addon) * 100) / 100;
}

function buildSampleShareMessage(
  ps: Pick<PriceSampleList, 'sampleNumber' | 'title' | 'customerName' | 'items' | 'pricingTier' | 'notes'>,
  businessName: string,
  currency: string,
  link: string
): string {
  const lines = ps.items
    .slice(0, 12)
    .map(
      (it, idx) =>
        `${idx + 1}. ${it.name} — ${formatMoney(it.unitPrice, currency)} / ${it.unit}${
          it.notes ? ` (${it.notes})` : ''
        }`
    );
  const extra = ps.items.length > 12 ? `\n...plus ${ps.items.length - 12} more items.` : '';
  const trimmedNotes = (ps.notes || '').trim();
  const hasPrintingOnlyNote = /printing only/i.test(trimmedNotes);
  const noteParts: string[] = [];
  if (ps.pricingTier !== 'designer' && !hasPrintingOnlyNote) {
    noteParts.push(`Note: ${NON_DESIGNER_PRINTING_NOTE}`);
  }
  if (trimmedNotes) {
    noteParts.push(trimmedNotes.startsWith('Note:') ? trimmedNotes : `Note: ${trimmedNotes}`);
  }
  const noteSection = noteParts.length > 0 ? `\n\n${noteParts.join('\n')}` : '';
  return `Hello ${ps.customerName},\nHere is your sample price list (${ps.sampleNumber}) from ${businessName}${
    ps.title ? ` — ${ps.title}` : ''
  }:\n\n${lines.join('\n')}${extra}${noteSection}\n\nView full printable price sheet:\n${link}`;
}

export function SamplePricesListPage() {
  const { workspace, activeBusiness, navigate, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'draft' | 'sent'>('all');
  const [deleteTarget, setDeleteTarget] = useState<PriceSampleList | null>(null);
  const [busy, setBusy] = useState(false);

  const lists = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (workspace?.priceSamples || [])
      .filter((p) => p.businessId === bizId)
      .filter((p) => statusFilter === 'all' || p.status === statusFilter)
      .filter(
        (p) =>
          !q ||
          `${p.sampleNumber} ${p.title} ${p.customerName} ${p.customerPhone || ''} ${p.items
            .map((i) => i.name)
            .join(' ')}`
            .toLowerCase()
            .includes(q)
      )
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }, [workspace?.priceSamples, bizId, search, statusFilter]);

  function copyShareLink(id: string) {
    const origin =
      activeBusiness?.paymentSettings?.paymentLinkBaseUrl?.replace(/\/+$/, '') ||
      window.location.origin;
    const url = `${origin}/price-samples/${id}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    toast('Shareable price list link copied.');
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await api.deletePriceSample(deleteTarget.id);
      setDeleteTarget(null);
      await refreshWorkspace();
      toast('Sample price list deleted.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Sample Price Lists</h1>
          <p className="text-sm text-muted-foreground">
            Select sample prices from your catalogue, add new customers or items, and send directly via WhatsApp or SMS.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => navigate('/sales/items')}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-border bg-card px-3.5 text-xs font-medium hover:bg-secondary cursor-pointer"
          >
            <Tag className="size-3.5" />
            Manage Catalogue
          </button>
          <button
            type="button"
            onClick={() => navigate('/sales/sample-prices/new')}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground hover:bg-primary/90 cursor-pointer"
          >
            <Plus className="size-4" />
            New Sample Price List
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3.5">
        <div className="relative w-full flex-1 sm:min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by sample #, customer, title, or item..."
            className="h-9 w-full rounded-md border border-input bg-background pl-9 pr-3 text-sm"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | 'draft' | 'sent')}
          className="h-9 rounded-md border border-input bg-background px-3 text-xs font-medium"
        >
          <option value="all">All statuses</option>
          <option value="sent">Sent</option>
          <option value="draft">Draft</option>
        </select>
      </div>

      {lists.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No sample price lists yet"
          description="Pick items from Products & Services (or create new items and customers on the spot) and share sample prices by WhatsApp or SMS."
          actionLabel="Create Sample Price List"
          onAction={() => navigate('/sales/sample-prices/new')}
        />
      ) : (
        <div className="rounded-xl border border-border bg-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-border bg-muted/40 text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 text-left font-medium">Sample #</th>
                  <th className="px-4 py-3 text-left font-medium">Customer</th>
                  <th className="px-4 py-3 text-left font-medium">Title &amp; Preview</th>
                  <th className="px-4 py-3 text-center font-medium">Items</th>
                  <th className="px-4 py-3 text-left font-medium">Status</th>
                  <th className="px-4 py-3 text-left font-medium">Created</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {lists.map((ps) => (
                  <tr key={ps.id} className="hover:bg-muted/20">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-primary whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => navigate(`/sales/sample-prices/${ps.id}`)}
                        className="hover:underline cursor-pointer"
                      >
                        {ps.sampleNumber}
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-foreground">{ps.customerName}</div>
                      {ps.customerPhone && (
                        <div className="text-xs text-muted-foreground">{ps.customerPhone}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 max-w-xs">
                      <div className="font-medium truncate">{ps.title}</div>
                      <div className="text-xs text-muted-foreground truncate">
                        {ps.items
                          .slice(0, 3)
                          .map((i) => `${i.name} (${formatMoney(i.unitPrice, currency)})`)
                          .join(', ')}
                        {ps.items.length > 3 ? ` +${ps.items.length - 3} more` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-center tabular-nums font-medium">
                      {ps.items.length}
                    </td>
                    <td className="px-4 py-3 space-y-1">
                      <StatusLabel status={ps.status} />
                      <div className="flex flex-wrap gap-1.5 text-[11px] text-muted-foreground">
                        {ps.whatsappSentAt && (
                          <span className="text-emerald-600 dark:text-emerald-400">WhatsApp sent</span>
                        )}
                        {ps.smsSentAt && <span className="text-primary">SMS sent</span>}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground whitespace-nowrap">
                      {formatDate(ps.createdAt)}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => copyShareLink(ps.id)}
                          title="Copy customer link"
                          className="rounded-md border border-border px-2.5 py-1.5 text-xs hover:bg-secondary cursor-pointer"
                        >
                          <Copy className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => navigate(`/sales/sample-prices/${ps.id}`)}
                          className="rounded-md border border-primary/30 bg-primary/10 px-3 py-1.5 text-xs font-medium text-primary hover:bg-primary/15 cursor-pointer"
                        >
                          Open / Send
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(ps)}
                          aria-label={`Delete ${ps.sampleNumber}`}
                          className="rounded-md border border-destructive/25 p-1.5 text-destructive hover:bg-destructive/10 cursor-pointer"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete sample price list?"
        message={`Remove ${deleteTarget?.sampleNumber || ''} (${deleteTarget?.customerName || ''})? Shared customer links to this list will stop working.`}
        confirmLabel="Delete"
        tone="danger"
        busy={busy}
        onCancel={() => !busy && setDeleteTarget(null)}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}

export function NewSamplePriceListPage() {
  const { workspace, activeBusiness, navigate, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';
  const prodCostPct = activeBusiness?.productionCostPercent ?? 74;

  const customers = useMemo(
    () =>
      (workspace?.customers || [])
        .filter((c) => c.businessId === bizId)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [workspace?.customers, bizId]
  );

  const catalogItems = useMemo(
    () =>
      (workspace?.items || [])
        .filter((i) => i.businessId === bizId && i.status === 'active')
        .sort((a, b) => a.name.localeCompare(b.name)),
    [workspace?.items, bizId]
  );

  // Customer selection state (identical workflow to DocumentBuilderPage / invoices)
  const [customerId, setCustomerId] = useState<string>('walk-in');
  const [newCustInline, setNewCustInline] = useState({
    name: '',
    partyType: 'individual',
    phone: '',
    email: '',
    address: '',
  });
  const [customerPhone, setCustomerPhone] = useState('');
  const [pricingTier, setPricingTier] = useState<'standard' | 'designer'>('standard');
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState(NON_DESIGNER_PRINTING_NOTE);
  const [autoSaveToCatalog, setAutoSaveToCatalog] = useState(true);

  // Catalogue search & filter
  const [itemSearch, setItemSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [subCategoryFilter, setSubCategoryFilter] = useState<'all' | LargeFormatSubCategory>('all');
  const [subCategoryAddons, setSubCategoryAddons] = useState<AddonInputsState>({
    ...DEFAULT_NON_DESIGNER_ADDONS,
  });

  // Selected & custom sample price lines
  const [selectedLines, setSelectedLines] = useState<DraftSampleLine[]>([]);

  // Quick-create Customer Modal (matching invoice builder)
  const newCustomerLabel =
    activeBusiness?.industry === 'printing_press' ? 'New print customer' : 'New customer';
  const [customerSearchDraft, setCustomerSearchDraft] = useState('');
  const [custModalOpen, setCustModalOpen] = useState(false);
  const [custForm, setCustForm] = useState({
    name: '',
    partyType: 'individual',
    phone: '',
    email: '',
    address: '',
  });
  const [custBusy, setCustBusy] = useState(false);

  function openNewCustomerModal(prefillName?: string) {
    const candidateName = (prefillName ?? customerSearchDraft).trim();
    setCustForm((prev) => ({
      ...prev,
      name: candidateName,
    }));
    setCustModalOpen(true);
  }

  // Quick-create Price List Item Modal (matching invoice builder + Large Format calculator)
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [itemForm, setItemForm] = useState({
    name: '',
    code: '',
    category: 'General Printing' as CatalogCategory,
    subCategory: 'banner' as LargeFormatSubCategory,
    material: 'banner' as LargeFormatMaterial,
    dimensionUnit: 'ft' as DimensionUnit,
    length: '',
    breadth: '',
    kind: 'service' as 'service' | 'product',
    unit: 'piece',
    unitPrice: '',
    designerUnitPrice: '',
    taxRate: '0',
  });
  const [itemBusy, setItemBusy] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [blacklistModalMatch, setBlacklistModalMatch] = useState<BlacklistMatch | null>(null);

  const selectedCatalogIds = useMemo(
    () => new Set(selectedLines.filter((l) => l.itemId).map((l) => l.itemId as string)),
    [selectedLines]
  );

  const tierEligibleCatalog = useMemo(() => {
    if (pricingTier === 'designer') {
      return catalogItems.filter((i) => hasDesignerRate(i));
    }
    return catalogItems;
  }, [catalogItems, pricingTier]);

  const availableCategories = useMemo(() => {
    if (pricingTier === 'designer') {
      const cats = Array.from(
        new Set(tierEligibleCatalog.map((i) => getDisplayCatalogCategory(i.category)))
      );
      return cats.length > 0 ? cats : DESIGNER_ELIGIBLE_CATEGORIES;
    }
    return UI_CATALOG_CATEGORIES;
  }, [pricingTier, tierEligibleCatalog]);

  const filteredCatalog = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    return tierEligibleCatalog
      .filter((i) => matchesCategoryAndSubCategory(i, categoryFilter, subCategoryFilter))
      .filter((i) => {
        if (!q) return true;
        const subLabel = getLargeFormatSubCategoryLabel(getLargeFormatSubCategory(i));
        return `${i.name} ${i.code} ${i.category || ''} ${subLabel} ${i.unit}`
          .toLowerCase()
          .includes(q);
      });
  }, [tierEligibleCatalog, itemSearch, categoryFilter, subCategoryFilter]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === customerId),
    [customers, customerId]
  );

  const liveBlacklistMatch = useMemo(
    () =>
      findBlacklistedCustomerMatch({
        businessId: bizId,
        customers: workspace?.customers || [],
        invoices: workspace?.invoices || [],
        customerId: customerId === 'walk-in' || customerId === 'new-inline' ? undefined : customerId,
        name:
          customerId === 'new-inline'
            ? newCustInline.name
            : selectedCustomer?.name,
        phone:
          customerPhone ||
          (customerId === 'new-inline' ? newCustInline.phone : selectedCustomer?.phone),
        email:
          customerId === 'new-inline' ? newCustInline.email : selectedCustomer?.email,
      }),
    [
      bizId,
      workspace?.customers,
      workspace?.invoices,
      customerId,
      customerPhone,
      newCustInline.name,
      newCustInline.phone,
      newCustInline.email,
      selectedCustomer,
    ]
  );

  const quickCustBlacklistMatch = useMemo(
    () =>
      findBlacklistedCustomerMatch({
        businessId: bizId,
        customers: workspace?.customers || [],
        invoices: workspace?.invoices || [],
        name: custForm.name,
        phone: custForm.phone,
        email: custForm.email,
      }),
    [bizId, workspace?.customers, workspace?.invoices, custForm.name, custForm.phone, custForm.email]
  );

  useEffect(() => {
    if (customerId !== 'walk-in' && customerId !== 'new-inline' && selectedCustomer) {
      setCustomerPhone(selectedCustomer.phone || '');
    } else if (customerId === 'new-inline') {
      setCustomerPhone(newCustInline.phone);
    }
  }, [customerId, selectedCustomer, newCustInline.phone]);

  function applyQuickItemCalc(next: typeof itemForm): typeof itemForm {
    if (!isLargeFormatCategory(next.category)) return next;
    const enforcedMat: LargeFormatMaterial = subCategoryToMaterial(next.subCategory);
    const normalized = enforcedMat === next.material ? next : { ...next, material: enforcedMat };
    const L = Number(normalized.length);
    const B = Number(normalized.breadth);
    if (normalized.length.trim() !== '' && normalized.breadth.trim() !== '' && L > 0 && B > 0) {
      const calc = calculateLargeFormatPricing({
        length: L,
        breadth: B,
        unit: normalized.dimensionUnit,
        material: enforcedMat,
        business: activeBusiness,
      });
      return {
        ...normalized,
        material: enforcedMat,
        unit: normalized.dimensionUnit,
        unitPrice: String(calc.nonDesignerPrice),
        designerUnitPrice: String(calc.designerPrice),
      };
    }
    return normalized;
  }

  const quickItemIsLF = isLargeFormatCategory(itemForm.category);
  const quickItemLfCalc = useMemo(() => {
    if (!quickItemIsLF) return null;
    const L = Number(itemForm.length);
    const B = Number(itemForm.breadth);
    if (itemForm.length.trim() === '' || itemForm.breadth.trim() === '' || L <= 0 || B <= 0)
      return null;
    return calculateLargeFormatPricing({
      length: L,
      breadth: B,
      unit: itemForm.dimensionUnit,
      material: subCategoryToMaterial(itemForm.subCategory),
      business: activeBusiness,
    });
  }, [
    quickItemIsLF,
    itemForm.length,
    itemForm.breadth,
    itemForm.dimensionUnit,
    itemForm.subCategory,
    activeBusiness,
  ]);

  function recalculateLinesWithAddons(
    nextAddons: AddonInputsState,
    tier: 'standard' | 'designer' = pricingTier
  ) {
    setSelectedLines((prev) =>
      prev.map((line) => {
        if (line.itemId) {
          const matched = catalogItems.find((i) => i.id === line.itemId);
          if (!matched) return line;
          const nextPrice = getTierSamplePrice(matched, tier, nextAddons);
          return {
            ...line,
            baseUnitPrice: getBaseSamplePrice(matched, tier),
            unitPrice: nextPrice,
            designerUnitPrice: tier === 'designer' ? nextPrice : undefined,
          };
        }
        if (line.baseUnitPrice !== undefined) {
          const addon = getCategoryAddon(line.category, line.subCategory, nextAddons, undefined, line.name);
          const nextPrice = Math.round((line.baseUnitPrice + addon) * 100) / 100;
          return {
            ...line,
            unitPrice: nextPrice,
            designerUnitPrice: tier === 'designer' ? nextPrice : undefined,
          };
        }
        return line;
      })
    );
  }

  function updateSubCategoryAddon(key: keyof AddonInputsState, rawValue: string) {
    const nextAddons: AddonInputsState = {
      ...subCategoryAddons,
      [key]: rawValue,
    };
    setSubCategoryAddons(nextAddons);
    recalculateLinesWithAddons(nextAddons, pricingTier);
  }

  function resetSubCategoryAddons() {
    const defaults =
      pricingTier === 'designer'
        ? { ...DEFAULT_DESIGNER_ADDONS }
        : { ...DEFAULT_NON_DESIGNER_ADDONS };
    setSubCategoryAddons(defaults);
    recalculateLinesWithAddons(defaults, pricingTier);
  }

  function handleTierChange(nextTier: 'standard' | 'designer') {
    const nextAddons =
      nextTier === 'designer'
        ? { ...DEFAULT_DESIGNER_ADDONS }
        : { ...DEFAULT_NON_DESIGNER_ADDONS };
    setPricingTier(nextTier);
    setSubCategoryAddons(nextAddons);
    setNotes((prev) => {
      const trimmed = prev.trim();
      if (
        !trimmed ||
        trimmed === NON_DESIGNER_PRINTING_NOTE ||
        trimmed === DESIGNER_DEFAULT_NOTE
      ) {
        return nextTier === 'designer' ? DESIGNER_DEFAULT_NOTE : NON_DESIGNER_PRINTING_NOTE;
      }
      if (nextTier === 'standard' && !/printing only/i.test(trimmed)) {
        return `${NON_DESIGNER_PRINTING_NOTE}\n${trimmed}`;
      }
      if (nextTier === 'designer' && trimmed.startsWith(NON_DESIGNER_PRINTING_NOTE)) {
        const rest = trimmed.slice(NON_DESIGNER_PRINTING_NOTE.length).trim();
        return rest || DESIGNER_DEFAULT_NOTE;
      }
      return prev;
    });
    if (nextTier === 'designer' && categoryFilter !== 'all' && !DESIGNER_ELIGIBLE_CATEGORIES.includes(categoryFilter as CatalogCategory)) {
      setCategoryFilter('all');
    }
    let droppedCount = 0;
    setSelectedLines((prev) => {
      const nextLines: DraftSampleLine[] = [];
      for (const line of prev) {
        if (!line.itemId) {
          const addon = getCategoryAddon(line.category, line.subCategory, nextAddons, undefined, line.name);
          const nextPrice =
            line.baseUnitPrice !== undefined
              ? Math.round((line.baseUnitPrice + addon) * 100) / 100
              : line.unitPrice;
          nextLines.push({
            ...line,
            unitPrice: nextPrice,
            designerUnitPrice: nextTier === 'designer' ? nextPrice : undefined,
          });
          continue;
        }
        const matched = catalogItems.find((i) => i.id === line.itemId);
        if (!matched) {
          nextLines.push(line);
          continue;
        }
        if (nextTier === 'designer' && !hasDesignerRate(matched)) {
          droppedCount += 1;
          continue;
        }
        const nextPrice = getTierSamplePrice(matched, nextTier, nextAddons);
        nextLines.push({
          ...line,
          baseUnitPrice: getBaseSamplePrice(matched, nextTier),
          unitPrice: nextPrice,
          designerUnitPrice: nextTier === 'designer' ? nextPrice : undefined,
        });
      }
      return nextLines;
    });
    if (droppedCount > 0) {
      toast(`Removed ${droppedCount} non-designer item${droppedCount === 1 ? '' : 's'} not on the Designer price tier.`);
    }
  }

  function addCatalogItemToSamples(item: CatalogItem) {
    setSelectedLines((prev) => {
      if (prev.some((l) => l.itemId === item.id)) {
        return prev.filter((l) => l.itemId !== item.id);
      }
      const tierPrice = getTierSamplePrice(item, pricingTier, subCategoryAddons);
      const subCat = getLargeFormatSubCategory(item) || undefined;
      const next: DraftSampleLine = {
        localKey: `cat-${item.id}`,
        itemId: item.id,
        code: item.code,
        name: item.name,
        category: getDisplayCatalogCategory(item.category),
        ...(subCat ? { subCategory: subCat } : {}),
        unit: item.unit || 'piece',
        baseUnitPrice: getBaseSamplePrice(item, pricingTier),
        unitPrice: tierPrice,
        designerUnitPrice: pricingTier === 'designer' ? tierPrice : undefined,
        notes: '',
      };
      return [...prev, next];
    });
  }

  function selectAllFiltered() {
    setSelectedLines((prev) => {
      const existingIds = new Set(prev.filter((l) => l.itemId).map((l) => l.itemId as string));
      const additions: DraftSampleLine[] = [];
      for (const item of filteredCatalog) {
        if (!existingIds.has(item.id)) {
          const tierPrice = getTierSamplePrice(item, pricingTier, subCategoryAddons);
          const subCat = getLargeFormatSubCategory(item) || undefined;
          additions.push({
            localKey: `cat-${item.id}`,
            itemId: item.id,
            code: item.code,
            name: item.name,
            category: getDisplayCatalogCategory(item.category),
            ...(subCat ? { subCategory: subCat } : {}),
            unit: item.unit || 'piece',
            baseUnitPrice: getBaseSamplePrice(item, pricingTier),
            unitPrice: tierPrice,
            designerUnitPrice: pricingTier === 'designer' ? tierPrice : undefined,
            notes: '',
          });
        }
      }
      return [...prev, ...additions];
    });
  }

  function addCustomSampleLine() {
    const defaultCat: CatalogCategory = pricingTier === 'designer' ? 'Large Format Printing' : 'General Printing';
    const defaultSub: LargeFormatSubCategory | undefined = defaultCat === 'Large Format Printing' ? 'banner' : undefined;
    const defaultAddon = getCategoryAddon(defaultCat, defaultSub, subCategoryAddons);
    setSelectedLines((prev) => [
      ...prev,
      {
        localKey: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        itemId: null,
        isCustom: true,
        name: '',
        category: defaultCat,
        ...(defaultSub ? { subCategory: defaultSub } : {}),
        unit: pricingTier === 'designer' ? 'ft' : 'piece',
        baseUnitPrice: 0,
        unitPrice: defaultAddon,
        notes: '',
      },
    ]);
  }

  function updateSelectedLine(localKey: string, patch: Partial<DraftSampleLine>) {
    setSelectedLines((prev) =>
      prev.map((l) => (l.localKey === localKey ? { ...l, ...patch } : l))
    );
  }

  function removeSelectedLine(localKey: string) {
    setSelectedLines((prev) => prev.filter((l) => l.localKey !== localKey));
  }

  async function saveQuickCustomer(e: React.FormEvent) {
    e.preventDefault();
    if (quickCustBlacklistMatch) {
      setBlacklistModalMatch(quickCustBlacklistMatch);
      return;
    }
    setCustBusy(true);
    try {
      const created = await api.createCustomer({
        businessId: bizId,
        ...custForm,
        customerType: pricingTier === 'designer' ? 'Designer' : 'Standard',
      });
      await refreshWorkspace();
      setCustomerId(created.id);
      setCustomerSearchDraft('');
      setCustomerPhone(created.phone || '');
      setCustForm({ name: '', partyType: 'individual', phone: '', email: '', address: '' });
      setCustModalOpen(false);
      toast(`Customer "${created.name}" created & selected.`);
    } catch (err) {
      const alertMatch = extractBlacklistAlert(err);
      if (alertMatch) {
        setBlacklistModalMatch(alertMatch);
      } else {
        toast((err as Error).message, 'error');
      }
    } finally {
      setCustBusy(false);
    }
  }

  async function saveQuickItem(e: React.FormEvent) {
    e.preventDefault();
    setItemBusy(true);
    try {
      const isDesignerMode = pricingTier === 'designer';
      const isLF = isLargeFormatCategory(itemForm.category);
      const effectiveSub = isLF ? itemForm.subCategory : undefined;
      const effectiveMaterial: LargeFormatMaterial = subCategoryToMaterial(effectiveSub);
      const lenNum = Number(itemForm.length);
      const brdNum = Number(itemForm.breadth);
      const hasDims =
        isLF && itemForm.length.trim() !== '' && itemForm.breadth.trim() !== '' && lenNum > 0 && brdNum > 0;
      const rates = isLF ? getBusinessSqftRates(effectiveMaterial, activeBusiness) : undefined;
      const designerVal = isDesignerMode
        ? Number(itemForm.designerUnitPrice || 0)
        : isLF && itemForm.designerUnitPrice.trim() !== ''
          ? Number(itemForm.designerUnitPrice)
          : undefined;
      const sell = isDesignerMode
        ? itemForm.unitPrice.trim() !== ''
          ? Number(itemForm.unitPrice)
          : designerVal || 0
        : Number(itemForm.unitPrice || 0);
      const created = await api.createItem({
        businessId: bizId,
        name: itemForm.name,
        code: itemForm.code,
        category: itemForm.category,
        ...(isLF && effectiveSub ? { subCategory: effectiveSub } : {}),
        kind: itemForm.kind,
        unit: itemForm.unit || (hasDims ? itemForm.dimensionUnit : isLF ? 'sq.ft' : 'piece'),
        unitPrice: sell,
        ...(isLF || isDesignerMode
          ? {
              ...(isLF ? { material: effectiveMaterial } : {}),
              ...(hasDims ? { length: lenNum, breadth: brdNum, dimensionUnit: itemForm.dimensionUnit } : {}),
              ...(hasDims && rates
                ? { pricePerSqft: rates.nonDesignerRate, designerPricePerSqft: rates.designerRate }
                : {}),
              ...(designerVal !== undefined ? { designerUnitPrice: designerVal } : {}),
            }
          : {}),
        costPrice: Math.round(sell * (prodCostPct / 100) * 100) / 100,
        taxRate: Number(itemForm.taxRate || 0),
        status: 'active',
      });
      await refreshWorkspace();
      const createdTierPrice = getTierSamplePrice(created, pricingTier, subCategoryAddons);
      const createdSub = getLargeFormatSubCategory(created) || effectiveSub;
      setSelectedLines((prev) => [
        ...prev,
        {
          localKey: `cat-${created.id}`,
          itemId: created.id,
          code: created.code,
          name: created.name,
          category: getDisplayCatalogCategory(created.category || itemForm.category),
          ...(createdSub ? { subCategory: createdSub } : {}),
          unit: created.unit || 'piece',
          baseUnitPrice: getBaseSamplePrice(created, pricingTier),
          unitPrice: createdTierPrice,
          designerUnitPrice: pricingTier === 'designer' ? createdTierPrice : undefined,
          notes: '',
        },
      ]);
      setItemForm({
        name: '',
        code: '',
        category: isDesignerMode ? 'Large Format Printing' : 'General Printing',
        subCategory: 'banner',
        material: 'banner',
        dimensionUnit: 'ft',
        length: '',
        breadth: '',
        kind: 'service',
        unit: isDesignerMode ? 'ft' : 'piece',
        unitPrice: '',
        designerUnitPrice: '',
        taxRate: '0',
      });
      setItemModalOpen(false);
      toast(`"${created.name}" added to Products & Services & selected.`);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setItemBusy(false);
    }
  }

  async function saveAndOptionallySend(action: 'draft' | 'save' | 'whatsapp' | 'sms') {
    if (!bizId) {
      toast('Select a business first.', 'error');
      return;
    }
    if (customerId === 'new-inline' && !newCustInline.name.trim()) {
      toast('Enter the new customer name or switch customer selection.', 'error');
      return;
    }
    const cleanItems = selectedLines
      .map((l) => {
        const cat = getDisplayCatalogCategory(
          l.category || (pricingTier === 'designer' ? 'Large Format Printing' : 'Others')
        );
        const sub = isLargeFormatCategory(cat)
          ? l.subCategory || normalizeLargeFormatSubCategory(undefined, cat, undefined, l.name)
          : undefined;
        return {
          itemId: l.itemId,
          code: l.code,
          name: l.name.trim(),
          category: cat,
          ...(sub ? { subCategory: sub } : {}),
          unit: (l.unit || 'piece').trim(),
          ...(l.baseUnitPrice !== undefined ? { baseUnitPrice: Math.max(0, Number(l.baseUnitPrice)) } : {}),
          unitPrice: Math.max(0, Number(l.unitPrice || 0)),
          ...(pricingTier === 'designer'
            ? { designerUnitPrice: Math.max(0, Number(l.designerUnitPrice ?? l.unitPrice ?? 0)) }
            : {}),
          notes: l.notes?.trim() || undefined,
        };
      })
      .filter((l) => l.name.length > 0);

    if (cleanItems.length === 0) {
      toast('Select or add at least one sample item with a name.', 'error');
      return;
    }

    const effectivePhone = (
      customerPhone ||
      (customerId === 'new-inline' ? newCustInline.phone : selectedCustomer?.phone) ||
      ''
    ).trim();

    if (action === 'sms' && !effectivePhone) {
      toast('Enter the customer phone number before sending by SMS.', 'error');
      return;
    }

    if (liveBlacklistMatch) {
      setBlacklistModalMatch(liveBlacklistMatch);
      return;
    }

    setSubmitting(true);
    try {
      const custName =
        customerId === 'new-inline'
          ? newCustInline.name.trim()
          : customerId === 'walk-in'
          ? 'Walk-in customer'
          : selectedCustomer?.name || 'Walk-in customer';

      const finalNotes =
        pricingTier === 'standard'
          ? /printing only/i.test(notes)
            ? notes.trim()
            : [NON_DESIGNER_PRINTING_NOTE, notes.trim()].filter(Boolean).join('\n')
          : notes.trim();

      const created = await api.createPriceSample({
        businessId: bizId,
        customerId,
        customerName: custName,
        customerPhone: effectivePhone,
        ...(customerId === 'new-inline'
          ? {
              newCustomer: {
                name: newCustInline.name.trim(),
                partyType: newCustInline.partyType,
                phone: effectivePhone || newCustInline.phone.trim(),
                email: newCustInline.email.trim(),
                address: newCustInline.address.trim(),
              },
            }
          : {}),
        pricingTier,
        subCategoryAddons: toNumericAddons(subCategoryAddons),
        title: title.trim() || `Sample Price List — ${custName}`,
        items: cleanItems,
        notes: finalNotes,
        autoSaveToCatalog,
        status: action === 'whatsapp' ? 'sent' : action === 'draft' ? 'draft' : 'draft',
      });

      const origin =
        activeBusiness?.paymentSettings?.paymentLinkBaseUrl?.replace(/\/+$/, '') ||
        window.location.origin;
      const sampleLink = `${origin}/price-samples/${created.id}`;

      if (action === 'whatsapp') {
        const msg = buildSampleShareMessage(
          created,
          activeBusiness?.name || "G'GAP",
          currency,
          sampleLink
        );
        const waHref =
          whatsappUrl(effectivePhone, msg) || `https://wa.me/?text=${encodeURIComponent(msg)}`;
        await api
          .updatePriceSample(created.id, {
            status: 'sent',
            whatsappSentAt: new Date().toISOString(),
          })
          .catch(() => {});
        const a = document.createElement('a');
        a.href = waHref;
        a.target = '_blank';
        a.rel = 'noreferrer';
        document.body.appendChild(a);
        a.click();
        a.remove();
        await refreshWorkspace();
        toast(`Saved ${created.sampleNumber} & opened WhatsApp.`);
        navigate(`/sales/sample-prices/${created.id}`);
        return;
      }

      if (action === 'sms') {
        try {
          const smsRes = await api.sendPriceSampleSms(created.id, { phone: effectivePhone });
          await refreshWorkspace();
          toast(`Saved ${created.sampleNumber} & sent SMS to ${smsRes.recipient}.`);
        } catch (smsErr) {
          await refreshWorkspace();
          toast(
            `Saved ${created.sampleNumber}, but SMS failed: ${(smsErr as Error).message}`,
            'error'
          );
        }
        navigate(`/sales/sample-prices/${created.id}`);
        return;
      }

      await refreshWorkspace();
      toast(`Sample price list ${created.sampleNumber} saved.`);
      navigate(`/sales/sample-prices/${created.id}`);
    } catch (err) {
      const alertMatch = extractBlacklistAlert(err);
      if (alertMatch) {
        setBlacklistModalMatch(alertMatch);
      } else {
        toast((err as Error).message, 'error');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="w-full min-w-0 max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <button
            type="button"
            onClick={() => navigate('/sales/sample-prices')}
            className="text-xs text-muted-foreground hover:text-foreground cursor-pointer"
          >
            ← Back to sample price lists
          </button>
          <h1 className="text-2xl font-semibold tracking-tight mt-1">
            Create &amp; Send Sample Price List
          </h1>
          <p className="text-sm text-muted-foreground">
            Select sample items from your catalogue, add new customers or new price list items just like creating an invoice, and send via WhatsApp or SMS.
          </p>
        </div>
      </div>

      {/* Customer & Price List Header Card */}
      <div className="rounded-xl border border-border bg-card p-5 space-y-4">
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <div className="lg:col-span-2 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-medium text-muted-foreground">
                Customer
              </label>
              <button
                type="button"
                onClick={() => openNewCustomerModal()}
                className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline cursor-pointer"
              >
                <UserPlus className="size-3.5" />
                + {newCustomerLabel}
              </button>
            </div>
            <CustomerSearchSelect
              customers={customers}
              value={customerId}
              newCustomerLabel={newCustomerLabel}
              onSearchTextChange={setCustomerSearchDraft}
              onChange={(next, matchedCustomer) => {
                setCustomerId(next);
                if (next === 'new-inline' && customerSearchDraft.trim() && !newCustInline.name.trim()) {
                  setNewCustInline((prev) => ({ ...prev, name: customerSearchDraft.trim() }));
                }
                if (next !== 'new-inline' && next !== 'walk-in' && matchedCustomer) {
                  setCustomerPhone(matchedCustomer.phone || '');
                  const nextTier =
                    matchedCustomer.customerType?.toLowerCase() === 'designer'
                      ? 'designer'
                      : 'standard';
                  if (nextTier !== pricingTier) {
                    handleTierChange(nextTier);
                  }
                } else if (next === 'walk-in') {
                  setCustomerPhone('');
                }
              }}
              onCreateWithName={(prefillName) => openNewCustomerModal(prefillName)}
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">
              Customer Phone (WhatsApp / SMS)
            </label>
            <input
              type="tel"
              value={customerPhone}
              onChange={(e) => {
                setCustomerPhone(e.target.value);
                if (customerId === 'new-inline') {
                  setNewCustInline((prev) => ({ ...prev, phone: e.target.value }));
                }
              }}
              placeholder="e.g. 0241234567"
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">
              Pricing Tier
            </label>
            <select
              value={pricingTier}
              onChange={(e) =>
                handleTierChange(e.target.value as 'standard' | 'designer')
              }
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="standard">Non-Designer (Standard)</option>
              <option value="designer">Designer Rate</option>
            </select>
          </div>
        </div>

        {customerId === 'new-inline' && (
          <div className="rounded-lg border border-primary/25 bg-primary/5 p-3.5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <input
              required
              placeholder="New customer name*"
              value={newCustInline.name}
              onChange={(e) =>
                setNewCustInline({ ...newCustInline, name: e.target.value })
              }
              className="h-9 rounded-md border border-input bg-background px-3 text-sm"
            />
            <select
              value={newCustInline.partyType}
              onChange={(e) =>
                setNewCustInline({ ...newCustInline, partyType: e.target.value })
              }
              className="h-9 rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="individual">Individual</option>
              <option value="organization">Organization</option>
            </select>
            <input
              type="email"
              placeholder="Email (optional)"
              value={newCustInline.email}
              onChange={(e) =>
                setNewCustInline({ ...newCustInline, email: e.target.value })
              }
              className="h-9 rounded-md border border-input bg-background px-3 text-sm"
            />
            <input
              placeholder="Town / Address"
              value={newCustInline.address}
              onChange={(e) =>
                setNewCustInline({ ...newCustInline, address: e.target.value })
              }
              className="h-9 rounded-md border border-input bg-background px-3 text-sm"
            />
            <p className="sm:col-span-2 lg:col-span-4 text-[11px] text-muted-foreground">
              This new customer will automatically be saved to your Customers directory when you save or send this price list.
            </p>
          </div>
        )}

        {liveBlacklistMatch && (
          <BlacklistInlineWarning
            match={liveBlacklistMatch}
            currency={currency}
            onReview={() => setBlacklistModalMatch(liveBlacklistMatch)}
          />
        )}

        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">
              Price List Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Printing & Large Format Sample Prices"
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">
              Notes for Customer
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional delivery, validity, or payment terms note..."
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs leading-relaxed"
            />
          </div>
        </div>
      </div>

      {/* Sub-Category Price Add-on Controls */}
      <div className="rounded-xl border border-primary/25 bg-primary/5 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold flex items-center gap-1.5">
              <Tag className="size-4 text-primary" />
              Price Add-on to Original Price List (by Sub-Category)
            </h2>
            <p className="text-xs text-muted-foreground">
              Choose how much to add on top of the original {pricingTier === 'designer' ? 'Designer' : 'Non-Designer'} price list for each Large Format sub-category{pricingTier === 'standard' ? ' and other items' : ''}. Sample prices below recalculate immediately.
            </p>
          </div>
          <button
            type="button"
            onClick={resetSubCategoryAddons}
            className="rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium hover:bg-secondary cursor-pointer"
          >
            Reset defaults ({pricingTier === 'designer' ? '+0' : '+20'})
          </button>
        </div>
        <div className={`grid gap-3 sm:grid-cols-2 ${pricingTier === 'standard' ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}>
          <label className="space-y-1 text-xs">
            <span className="font-medium text-foreground">Labels (+{currency})</span>
            <input
              type="number"
              step="0.01"
              min="0"
              value={subCategoryAddons.labels}
              onChange={(e) => updateSubCategoryAddon('labels', e.target.value)}
              className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm font-medium tabular-nums"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-medium text-foreground">Banner (Flexy) (+{currency})</span>
            <input
              type="number"
              step="0.01"
              min="0"
              value={subCategoryAddons.banner}
              onChange={(e) => updateSubCategoryAddon('banner', e.target.value)}
              className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm font-medium tabular-nums"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-medium text-foreground">SAV (Sticker) (+{currency})</span>
            <input
              type="number"
              step="0.01"
              min="0"
              value={subCategoryAddons.sav}
              onChange={(e) => updateSubCategoryAddon('sav', e.target.value)}
              className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm font-medium tabular-nums"
            />
          </label>
          {pricingTier === 'standard' && (
            <label className="space-y-1 text-xs">
              <span className="font-medium text-foreground">Other Categories (+{currency})</span>
              <input
                type="number"
                step="0.01"
                min="0"
                value={subCategoryAddons.other}
                onChange={(e) => updateSubCategoryAddon('other', e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm font-medium tabular-nums"
              />
            </label>
          )}
        </div>
      </div>

      {/* Main Two-Column Picker + Selected Price List */}
      <div className="grid gap-5 lg:grid-cols-12 items-start">
        {/* Left: Catalogue Selector */}
        <div className="min-w-0 lg:col-span-5 rounded-xl border border-border bg-card p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold">1. Select from Price List</h2>
              <p className="text-xs text-muted-foreground">
                {pricingTier === 'designer'
                  ? 'Showing Designer sample prices + sub-category add-ons.'
                  : 'Showing Non-Designer sample prices + sub-category add-ons.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                const isDes = pricingTier === 'designer';
                setItemForm((prev) => ({
                  ...prev,
                  name: '',
                  code: '',
                  category: isDes ? 'Large Format Printing' : 'General Printing',
                  subCategory: 'banner',
                  unit: isDes ? 'ft' : 'piece',
                  unitPrice: '',
                  designerUnitPrice: '',
                }));
                setItemModalOpen(true);
              }}
              className="inline-flex items-center gap-1 rounded-md border border-primary/35 bg-primary/10 px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-primary/15 cursor-pointer"
            >
              <Plus className="size-3.5" />
              New Price Item
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            <div className="relative w-full flex-1 sm:min-w-[160px]">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                value={itemSearch}
                onChange={(e) => setItemSearch(e.target.value)}
                placeholder="Search catalogue items..."
                className="h-9 w-full rounded-md border border-input bg-background pl-8 pr-2.5 text-xs"
              />
            </div>
            <select
              value={categoryFilter}
              onChange={(e) => {
                const nextCat = e.target.value;
                setCategoryFilter(nextCat);
                if (nextCat !== 'all' && nextCat !== LARGE_FORMAT_CATEGORY) {
                  setSubCategoryFilter('all');
                }
              }}
              className="h-9 rounded-md border border-input bg-background px-2.5 text-xs"
            >
              <option value="all">
                {pricingTier === 'designer' ? 'All Designer categories' : 'All categories'}
              </option>
              {availableCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            {(categoryFilter === 'all' || categoryFilter === LARGE_FORMAT_CATEGORY) && (
              <select
                value={subCategoryFilter}
                onChange={(e) =>
                  setSubCategoryFilter(e.target.value as 'all' | LargeFormatSubCategory)
                }
                aria-label="Filter by Large Format sub-category"
                className="h-9 rounded-md border border-input bg-background px-2.5 text-xs"
              >
                <option value="all">All sub-categories</option>
                {LARGE_FORMAT_SUBCATEGORIES.map((sc) => (
                  <option key={sc.value} value={sc.value}>
                    {sc.label}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>
              {filteredCatalog.length}{' '}
              {pricingTier === 'designer' ? 'designer' : 'non-designer'} item(s)
            </span>
            {filteredCatalog.length > 0 && (
              <button
                type="button"
                onClick={selectAllFiltered}
                className="text-primary hover:underline font-medium cursor-pointer"
              >
                + Select all visible
              </button>
            )}
          </div>

          <div className="max-h-[460px] overflow-y-auto divide-y divide-border/60 rounded-lg border border-border">
            {filteredCatalog.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted-foreground">
                No matching {pricingTier === 'designer' ? 'designer ' : ''}catalogue items. Click{' '}
                <strong>New Price Item</strong> above to create one.
              </div>
            ) : (
              filteredCatalog.map((item) => {
                const picked = selectedCatalogIds.has(item.id);
                const basePrice = getBaseSamplePrice(item, pricingTier);
                const addon = getCategoryAddon(
                  item.category,
                  item.subCategory,
                  subCategoryAddons,
                  item.material,
                  item.name
                );
                const effectivePrice = getTierSamplePrice(item, pricingTier, subCategoryAddons);
                const subLabel = getLargeFormatSubCategoryLabel(getLargeFormatSubCategory(item));
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => addCatalogItemToSamples(item)}
                    className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 text-left transition-colors cursor-pointer ${
                      picked ? 'bg-primary/10' : 'hover:bg-muted/40'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`flex size-5 shrink-0 items-center justify-center rounded border ${
                          picked
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-input bg-background'
                        }`}
                      >
                        {picked && <Check className="size-3.5" />}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-medium truncate text-foreground">
                          {item.name}
                        </div>
                        <div className="text-[11px] text-muted-foreground truncate">
                          {item.code ? `${item.code} · ` : ''}
                          {getDisplayCatalogCategory(item.category)}
                          {subLabel ? ` (${subLabel})` : ''} · per {item.unit || 'piece'}
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs font-semibold tabular-nums text-foreground">
                        {formatMoney(effectivePrice, currency)}
                      </div>
                      <div
                        className={`text-[10px] ${
                          pricingTier === 'designer' ? 'text-primary' : 'text-muted-foreground'
                        }`}
                      >
                        {addon > 0
                          ? `Base ${formatMoney(basePrice, currency)} + ${formatMoney(addon, currency)}`
                          : pricingTier === 'designer'
                            ? 'Designer rate'
                            : 'Original rate'}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Selected Sample Price List */}
        <div className="min-w-0 lg:col-span-7 rounded-xl border border-border bg-card p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold">
                2. Selected Sample Prices ({selectedLines.length})
              </h2>
              <p className="text-xs text-muted-foreground">
                {pricingTier === 'designer'
                  ? 'Designer rates plus any sub-category add-on — adjust prices or add custom designer items before sending.'
                  : "Non-Designer rates include each sub-category's price add-on, plus the printing-only & designer's fee note."}
              </p>
            </div>
            <button
              type="button"
              onClick={addCustomSampleLine}
              className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-secondary cursor-pointer"
            >
              <Plus className="size-3.5" />
              Add Custom Item
            </button>
          </div>

          {selectedLines.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-10 text-center space-y-2">
              <p className="text-sm font-medium text-foreground">No sample items selected yet</p>
              <p className="text-xs text-muted-foreground">
                Tick items on the left price list or click <strong>Add Custom Item</strong> /{' '}
                <strong>New Price Item</strong> to build your customer sample price list.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full min-w-[540px] text-xs">
                <thead className="border-b border-border bg-muted/40 text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2.5 text-left font-medium">Item / Service</th>
                    <th className="px-2 py-2.5 text-left font-medium w-24">Unit</th>
                    <th className="px-2 py-2.5 text-right font-medium w-32">
                      {pricingTier === 'designer'
                        ? `Designer Price (${currency})`
                        : `Non-Designer (${currency})`}
                    </th>
                    <th className="px-2 py-2.5 text-left font-medium">Optional Note</th>
                    <th className="px-2 py-2.5 w-9" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {selectedLines.map((line) => {
                    const lineSubLabel = getLargeFormatSubCategoryLabel(line.subCategory);
                    const lineIsLF = isLargeFormatCategory(line.category);
                    const lineAddon = getCategoryAddon(
                      line.category,
                      line.subCategory,
                      subCategoryAddons,
                      undefined,
                      line.name
                    );
                    return (
                    <tr key={line.localKey} className="align-top">
                      <td className="p-2 space-y-1">
                        {line.itemId ? (
                          <div>
                            <div className="font-medium text-foreground">{line.name}</div>
                            <div className="text-[11px] text-muted-foreground">
                              {getDisplayCatalogCategory(line.category) || 'Catalogue'}
                              {lineSubLabel ? ` · ${lineSubLabel}` : ''}
                              {line.baseUnitPrice !== undefined && lineAddon > 0
                                ? ` · ${formatMoney(line.baseUnitPrice, currency)} + ${formatMoney(lineAddon, currency)}`
                                : ''}
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-1">
                            <input
                              type="text"
                              required
                              placeholder="Enter new item name..."
                              value={line.name}
                              onChange={(e) =>
                                updateSelectedLine(line.localKey, { name: e.target.value })
                              }
                              className="h-8 w-full rounded border border-input bg-background px-2 text-xs"
                            />
                            <div className="flex gap-1.5">
                              <select
                                value={getDisplayCatalogCategory(
                                  line.category || (pricingTier === 'designer' ? 'Large Format Printing' : 'General Printing')
                                )}
                                onChange={(e) => {
                                  const nextCat = e.target.value as CatalogCategory;
                                  const nextIsLF = isLargeFormatCategory(nextCat);
                                  const nextSub = nextIsLF ? line.subCategory || 'banner' : undefined;
                                  const nextAddon = getCategoryAddon(nextCat, nextSub, subCategoryAddons, undefined, line.name);
                                  const base = line.baseUnitPrice ?? 0;
                                  updateSelectedLine(line.localKey, {
                                    category: nextCat,
                                    subCategory: nextSub,
                                    unitPrice: Math.round((base + nextAddon) * 100) / 100,
                                  });
                                }}
                                className="h-7 flex-1 rounded border border-input bg-background px-1.5 text-[11px]"
                              >
                                {(pricingTier === 'designer'
                                  ? DESIGNER_ELIGIBLE_CATEGORIES
                                  : UI_CATALOG_CATEGORIES
                                ).map((c) => (
                                  <option key={c} value={c}>
                                    {c}
                                  </option>
                                ))}
                              </select>
                              {lineIsLF && (
                                <select
                                  value={line.subCategory || 'banner'}
                                  onChange={(e) => {
                                    const nextSub = e.target.value as LargeFormatSubCategory;
                                    const nextAddon = getCategoryAddon(LARGE_FORMAT_CATEGORY, nextSub, subCategoryAddons);
                                    const base = line.baseUnitPrice ?? 0;
                                    updateSelectedLine(line.localKey, {
                                      subCategory: nextSub,
                                      unitPrice: Math.round((base + nextAddon) * 100) / 100,
                                    });
                                  }}
                                  className="h-7 rounded border border-input bg-background px-1.5 text-[11px]"
                                >
                                  {LARGE_FORMAT_SUBCATEGORIES.map((sc) => (
                                    <option key={sc.value} value={sc.value}>
                                      {sc.label}
                                    </option>
                                  ))}
                                </select>
                              )}
                            </div>
                          </div>
                        )}
                      </td>
                      <td className="p-2">
                        <input
                          type="text"
                          value={line.unit}
                          onChange={(e) =>
                            updateSelectedLine(line.localKey, { unit: e.target.value })
                          }
                          className="h-8 w-full rounded border border-input bg-background px-2 text-xs"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          step="0.01"
                          min={0}
                          value={line.unitPrice}
                          onChange={(e) => {
                            const entered = Number(e.target.value || 0);
                            const nextBase = Math.max(0, Math.round((entered - lineAddon) * 100) / 100);
                            updateSelectedLine(line.localKey, {
                              unitPrice: entered,
                              ...(line.itemId ? {} : { baseUnitPrice: nextBase }),
                            });
                          }}
                          className="h-8 w-full rounded border border-input bg-background px-2 text-right text-xs font-semibold tabular-nums"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="text"
                          placeholder="e.g. Full colour, glossy"
                          value={line.notes || ''}
                          onChange={(e) =>
                            updateSelectedLine(line.localKey, { notes: e.target.value })
                          }
                          className="h-8 w-full rounded border border-input bg-background px-2 text-xs"
                        />
                      </td>
                      <td className="p-2 text-center">
                        <button
                          type="button"
                          onClick={() => removeSelectedLine(line.localKey)}
                          aria-label="Remove sample item"
                          className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive cursor-pointer"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
            <input
              type="checkbox"
              checked={autoSaveToCatalog}
              onChange={(e) => setAutoSaveToCatalog(e.target.checked)}
              className="rounded border-input"
            />
            Auto-save new custom items into Products &amp; Services catalogue
          </label>

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
            <button
              type="button"
              disabled={submitting}
              onClick={() => navigate('/sales/sample-prices')}
              className="min-h-[40px] rounded-md border border-border px-4 text-xs font-medium hover:bg-secondary cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void saveAndOptionallySend('save')}
              className="min-h-[40px] rounded-md border border-border bg-card px-4 text-xs font-medium hover:bg-secondary cursor-pointer"
            >
              Save Price List
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void saveAndOptionallySend('whatsapp')}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-emerald-600/35 bg-emerald-500/10 px-4 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 cursor-pointer"
            >
              <Send className="size-3.5" />
              {submitting ? 'Saving...' : 'Save & Send by WhatsApp'}
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void saveAndOptionallySend('sms')}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
            >
              <MessageSquare className="size-3.5" />
              {submitting ? 'Sending...' : 'Save & Send by SMS'}
            </button>
          </div>
        </div>
      </div>

      {/* Quick Create Customer Modal (matching invoice builder) */}
      {custModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => !custBusy && setCustModalOpen(false)}
        >
          <form
            onSubmit={saveQuickCustomer}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl border border-border bg-card p-5 sm:p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">{newCustomerLabel}</h2>
              <button
                type="button"
                onClick={() => setCustModalOpen(false)}
                className="rounded p-1 text-muted-foreground hover:bg-secondary cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="space-y-3">
              <input
                required
                placeholder="Customer / Organization name*"
                value={custForm.name}
                onChange={(e) => setCustForm({ ...custForm, name: e.target.value })}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              />
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={custForm.partyType}
                  onChange={(e) => setCustForm({ ...custForm, partyType: e.target.value })}
                  className="h-10 rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="individual">Individual</option>
                  <option value="organization">Organization</option>
                </select>
                <input
                  required
                  placeholder="Phone*"
                  value={custForm.phone}
                  onChange={(e) => setCustForm({ ...custForm, phone: e.target.value })}
                  className="h-10 rounded-md border border-input bg-background px-3 text-sm"
                />
              </div>
              <input
                type="email"
                placeholder="Email (optional)"
                value={custForm.email}
                onChange={(e) => setCustForm({ ...custForm, email: e.target.value })}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              />
              <input
                placeholder="Town / Address"
                value={custForm.address}
                onChange={(e) => setCustForm({ ...custForm, address: e.target.value })}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              />
            </div>
            {quickCustBlacklistMatch && (
              <BlacklistInlineWarning
                match={quickCustBlacklistMatch}
                currency={currency}
                onReview={() => setBlacklistModalMatch(quickCustBlacklistMatch)}
              />
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCustModalOpen(false)}
                className="min-h-[38px] rounded-md border border-border px-4 text-sm cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={custBusy}
                className="min-h-[38px] rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground cursor-pointer"
              >
                {custBusy ? 'Saving...' : 'Create & Select'}
              </button>
            </div>
          </form>
        </div>
      )}

      <BlacklistedCustomerModal
        open={Boolean(blacklistModalMatch)}
        initialMatch={blacklistModalMatch}
        onClose={() => setBlacklistModalMatch(null)}
      />

      {/* Quick Create Catalog Item Modal (matching invoice builder) */}
      {itemModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => !itemBusy && setItemModalOpen(false)}
        >
          <form
            onSubmit={saveQuickItem}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl border border-border bg-card p-5 sm:p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">New Price List Item</h2>
              <button
                type="button"
                onClick={() => setItemModalOpen(false)}
                className="rounded p-1 text-muted-foreground hover:bg-secondary cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="space-y-3">
              <input
                required
                placeholder={
                  quickItemIsLF
                    ? itemForm.subCategory === 'labels'
                      ? 'Item name (e.g. Product Label Sticker 3 x 2 in)*'
                      : itemForm.subCategory === 'sav'
                        ? 'Item name (e.g. SAV Sticker 24 x 36 in)*'
                        : 'Item name (e.g. Flexy Banner 5 x 3 ft)*'
                    : 'Product or service name*'
                }
                value={itemForm.name}
                onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              />
              <select
                value={itemForm.category}
                onChange={(e) => {
                  const nextCat = e.target.value as CatalogCategory;
                  const nextIsLF = isLargeFormatCategory(nextCat);
                  setItemForm((prev) =>
                    applyQuickItemCalc({
                      ...prev,
                      category: nextCat,
                      material: nextIsLF ? subCategoryToMaterial(prev.subCategory) : prev.material,
                      unit: nextIsLF
                        ? prev.dimensionUnit
                        : prev.unit === 'ft' || prev.unit === 'inches' || prev.unit === 'sq.ft'
                        ? 'piece'
                        : prev.unit,
                      designerUnitPrice: nextIsLF ? prev.designerUnitPrice : '',
                      length: nextIsLF ? prev.length : '',
                      breadth: nextIsLF ? prev.breadth : '',
                    })
                  );
                }}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                {(pricingTier === 'designer'
                  ? DESIGNER_ELIGIBLE_CATEGORIES
                  : UI_CATALOG_CATEGORIES
                ).map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>

              {quickItemIsLF && (
                <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 font-semibold text-foreground">
                      <Calculator className="size-3.5 text-primary" />
                      Sub-Category &amp; Size Calculator
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      {itemForm.dimensionUnit === 'inches'
                        ? '(L × B ÷ 144) × rate'
                        : '(L × B) × rate'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={itemForm.subCategory}
                      onChange={(e) => {
                        const nextSub = e.target.value as LargeFormatSubCategory;
                        setItemForm((prev) =>
                          applyQuickItemCalc({
                            ...prev,
                            subCategory: nextSub,
                            material: subCategoryToMaterial(nextSub),
                          })
                        );
                      }}
                      className="h-9 rounded-md border border-input bg-background px-2 text-xs"
                    >
                      {LARGE_FORMAT_SUBCATEGORIES.map((sc) => (
                        <option key={sc.value} value={sc.value}>
                          {sc.label}
                        </option>
                      ))}
                    </select>
                    <select
                      value={itemForm.dimensionUnit}
                      onChange={(e) => {
                        const nextUnit = e.target.value as DimensionUnit;
                        setItemForm((prev) =>
                          applyQuickItemCalc({
                            ...prev,
                            dimensionUnit: nextUnit,
                            unit: nextUnit,
                          })
                        );
                      }}
                      className="h-9 rounded-md border border-input bg-background px-2 text-xs"
                    >
                      <option value="ft">Feet (ft)</option>
                      <option value="inches">Inches (in)</option>
                    </select>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder={`Length (${itemForm.dimensionUnit})`}
                      value={itemForm.length}
                      onChange={(e) =>
                        setItemForm((prev) =>
                          applyQuickItemCalc({ ...prev, length: e.target.value })
                        )
                      }
                      className="h-9 rounded-md border border-input bg-background px-2.5 text-xs tabular-nums"
                    />
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder={`Breadth (${itemForm.dimensionUnit})`}
                      value={itemForm.breadth}
                      onChange={(e) =>
                        setItemForm((prev) =>
                          applyQuickItemCalc({ ...prev, breadth: e.target.value })
                        )
                      }
                      className="h-9 rounded-md border border-input bg-background px-2.5 text-xs tabular-nums"
                    />
                  </div>
                  {quickItemLfCalc && (() => {
                    const modalAddon = getCategoryAddon(
                      itemForm.category,
                      itemForm.subCategory,
                      subCategoryAddons
                    );
                    return (
                    <div className="rounded border border-primary/20 bg-background px-2.5 py-2 grid grid-cols-2 gap-2 text-[11px] tabular-nums">
                      <div>
                        <div className="text-muted-foreground">Area</div>
                        <div className="font-semibold">{quickItemLfCalc.areaSqft} sq.ft</div>
                      </div>
                      {pricingTier === 'designer' ? (
                        <div>
                          <div className="text-muted-foreground">
                            Designer Price{modalAddon > 0 ? ` (+${formatMoney(modalAddon, currency)})` : ''}
                          </div>
                          <div className="font-semibold text-primary">
                            {formatMoney(quickItemLfCalc.designerPrice + modalAddon, currency)}
                          </div>
                        </div>
                      ) : (
                        <div>
                          <div className="text-muted-foreground">
                            Non-Designer{modalAddon > 0 ? ` (+${formatMoney(modalAddon, currency)})` : ''}
                          </div>
                          <div className="font-semibold">
                            {formatMoney(
                              quickItemLfCalc.nonDesignerPrice + modalAddon,
                              currency
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                    );
                  })()}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <select
                  value={itemForm.kind}
                  onChange={(e) =>
                    setItemForm({ ...itemForm, kind: e.target.value as 'service' | 'product' })
                  }
                  className="h-10 rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="service">Service</option>
                  <option value="product">Product</option>
                </select>
                <input
                  placeholder={quickItemIsLF ? 'Unit (ft, inches, sq.ft)' : 'Unit (piece, pack)'}
                  value={itemForm.unit}
                  onChange={(e) => setItemForm({ ...itemForm, unit: e.target.value })}
                  className="h-10 rounded-md border border-input bg-background px-3 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                {pricingTier === 'designer' ? (
                  <input
                    required
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder={`Designer price (${currency})*`}
                    value={itemForm.designerUnitPrice}
                    onChange={(e) =>
                      setItemForm({ ...itemForm, designerUnitPrice: e.target.value })
                    }
                    className="h-10 rounded-md border border-primary/50 bg-primary/5 px-3 text-sm tabular-nums"
                  />
                ) : (
                  <input
                    required
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder={`Original price (${currency})*`}
                    value={itemForm.unitPrice}
                    onChange={(e) => setItemForm({ ...itemForm, unitPrice: e.target.value })}
                    className="h-10 rounded-md border border-input bg-background px-3 text-sm tabular-nums"
                  />
                )}
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  placeholder="Default Tax %"
                  value={itemForm.taxRate}
                  onChange={(e) => setItemForm({ ...itemForm, taxRate: e.target.value })}
                  className="h-10 rounded-md border border-input bg-background px-3 text-sm tabular-nums"
                />
              </div>
              {(() => {
                const modalAddon = getCategoryAddon(
                  itemForm.category,
                  itemForm.subCategory,
                  subCategoryAddons
                );
                if (modalAddon <= 0) return null;
                return (
                  <p className="text-[11px] text-muted-foreground">
                    +{formatMoney(modalAddon, currency)} ({quickItemIsLF ? getLargeFormatSubCategoryLabel(itemForm.subCategory) : 'Other category'} add-on) will be added automatically on the sample price list.
                  </p>
                );
              })()}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setItemModalOpen(false)}
                className="min-h-[38px] rounded-md border border-border px-4 text-sm cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={itemBusy}
                className="min-h-[38px] rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground cursor-pointer"
              >
                {itemBusy ? 'Saving...' : 'Save & Add to Sample'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function SamplePriceDetailPage({ sampleId }: { sampleId: string }) {
  const { workspace, activeBusiness, navigate, refreshWorkspace, toast } = useApp();
  const ps = (workspace?.priceSamples || []).find((p) => p.id === sampleId);
  const cust = workspace?.customers.find((c) => c.id === ps?.customerId);
  const [recipientPhone, setRecipientPhone] = useState(ps?.customerPhone || cust?.phone || '');
  const [sendingSms, setSendingSms] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const next = ps?.customerPhone || cust?.phone || '';
    if (next) setRecipientPhone(next);
  }, [ps?.customerPhone, cust?.phone, ps?.id]);

  if (!ps) {
    return (
      <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
        Sample price list not found.
      </div>
    );
  }

  const currency = activeBusiness?.currency || 'GHS';
  const origin =
    activeBusiness?.paymentSettings?.paymentLinkBaseUrl?.replace(/\/+$/, '') ||
    window.location.origin;
  const sampleLink = `${origin}/price-samples/${ps.id}`;
  const shareMessage = buildSampleShareMessage(
    ps,
    activeBusiness?.name || "G'GAP",
    currency,
    sampleLink
  );
  const effectivePhone = recipientPhone.trim() || ps.customerPhone || cust?.phone || '';
  const waHref =
    whatsappUrl(effectivePhone, shareMessage) ||
    `https://wa.me/?text=${encodeURIComponent(shareMessage)}`;

  async function handleSendSms() {
    setSendingSms(true);
    try {
      const res = await api.sendPriceSampleSms(ps!.id, {
        phone: effectivePhone || undefined,
      });
      await refreshWorkspace({ silent: true });
      toast(`Sample price list sent by SMS to ${res.recipient}.`);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSendingSms(false);
    }
  }

  function handleWhatsappClick() {
    void api
      .updatePriceSample(ps!.id, {
        status: 'sent',
        whatsappSentAt: new Date().toISOString(),
        ...(effectivePhone ? { customerPhone: effectivePhone } : {}),
      })
      .then(() => refreshWorkspace({ silent: true }))
      .catch(() => {});
    toast('Opening WhatsApp with sample price list.');
  }

  function copyLink() {
    navigator.clipboard?.writeText(sampleLink).catch(() => {});
    toast('Shareable price list link copied.');
  }

  async function handleDelete() {
    setDeleting(true);
    try {
      await api.deletePriceSample(ps!.id);
      await refreshWorkspace();
      toast('Sample price list deleted.');
      navigate('/sales/sample-prices');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="w-full min-w-0 max-w-4xl space-y-5">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate('/sales/sample-prices')}
          className="text-sm text-muted-foreground hover:text-foreground cursor-pointer"
        >
          ← Back to sample price lists
        </button>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={waHref}
            target="_blank"
            rel="noreferrer"
            onClick={handleWhatsappClick}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-emerald-600/35 bg-emerald-500/10 px-3.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20"
          >
            <Send className="size-3.5" />
            Send by WhatsApp
          </a>
          <button
            type="button"
            disabled={sendingSms}
            onClick={() => void handleSendSms()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-primary/35 bg-primary/10 px-3.5 text-xs font-semibold text-primary hover:bg-primary/15 disabled:opacity-50 cursor-pointer"
          >
            <MessageSquare className="size-3.5" />
            {sendingSms ? 'Sending SMS...' : 'Send by SMS'}
          </button>
          <button
            type="button"
            onClick={copyLink}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-secondary cursor-pointer"
          >
            <Copy className="size-3.5" />
            Copy Link
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-secondary cursor-pointer"
          >
            <Printer className="size-3.5" />
            Print
          </button>
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-destructive/30 px-3 text-xs font-medium text-destructive hover:bg-destructive/10 cursor-pointer"
          >
            <Trash2 className="size-3.5" />
            Delete
          </button>
        </div>
      </div>

      {/* Delivery Controls */}
      <div className="no-print rounded-xl border border-border bg-card p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-muted-foreground">
              Customer Phone for WhatsApp / SMS
            </label>
            <input
              type="tel"
              value={recipientPhone}
              onChange={(e) => setRecipientPhone(e.target.value)}
              placeholder="e.g. 0241234567"
              className="h-9 w-52 rounded-md border border-input bg-background px-3 text-xs"
            />
          </div>
          <div className="text-xs text-muted-foreground space-y-0.5 pt-4">
            {ps.whatsappSentAt && (
              <div className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 mr-3">
                <CheckCircle2 className="size-3.5" />
                WhatsApp: {formatDateTime(ps.whatsappSentAt)}
              </div>
            )}
            {ps.smsSentAt && (
              <div className="inline-flex items-center gap-1 text-primary">
                <CheckCircle2 className="size-3.5" />
                SMS: {formatDateTime(ps.smsSentAt)}
              </div>
            )}
          </div>
        </div>
        <div className="text-xs text-muted-foreground">
          Share link:{' '}
          <a
            href={sampleLink}
            target="_blank"
            rel="noreferrer"
            className="text-primary underline break-all"
          >
            {sampleLink}
          </a>
        </div>
      </div>

      {/* Printable Sample Price Sheet */}
      <article className="rounded-xl border border-border bg-card p-6 sm:p-8 shadow-sm space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
          <div className="flex items-start gap-3.5">
            {activeBusiness?.logoUrl && (
              <img
                src={activeBusiness.logoUrl}
                alt={`${activeBusiness.name} logo`}
                className="size-14 shrink-0 rounded-lg border border-border bg-white p-1 object-contain"
              />
            )}
            <div className="space-y-0.5">
              <p className="text-xs font-bold uppercase tracking-widest text-primary">
                Sample Price List
              </p>
              <h1 className="text-2xl font-semibold">{activeBusiness?.name || "G'GAP"}</h1>
              {(activeBusiness?.address || activeBusiness?.phone || activeBusiness?.email) && (
                <p className="text-xs text-muted-foreground">
                  {[activeBusiness?.address, activeBusiness?.phone, activeBusiness?.email]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              )}
            </div>
          </div>
          <div className="text-right text-sm space-y-1">
            <div className="font-mono text-base font-bold text-primary">{ps.sampleNumber}</div>
            <div className="text-xs text-muted-foreground">Date: {formatDate(ps.createdAt)}</div>
            <div className="text-xs text-muted-foreground">
              Tier: {ps.pricingTier === 'designer' ? 'Designer Rate' : 'Non-Designer (Standard)'}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <div className="text-xs uppercase tracking-wide text-muted-foreground">Prepared for</div>
            <div className="text-base font-semibold">{ps.customerName}</div>
            {effectivePhone && (
              <div className="text-xs text-muted-foreground">{effectivePhone}</div>
            )}
          </div>
          <div className="text-right">
            <div className="text-xs uppercase tracking-wide text-muted-foreground">List Title</div>
            <div className="text-sm font-semibold text-foreground">{ps.title}</div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-border text-xs text-muted-foreground">
              <tr>
                <th className="py-2 text-left font-medium w-10">#</th>
                <th className="py-2 text-left font-medium">Item / Service</th>
                <th className="py-2 text-left font-medium">Category</th>
                <th className="py-2 text-left font-medium">Unit</th>
                <th className="py-2 text-right font-medium">
                  {ps.pricingTier === 'designer' ? 'Designer Price' : 'Non-Designer Price'}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {ps.items.map((it, idx) => (
                <tr key={idx}>
                  <td className="py-2.5 text-xs text-muted-foreground tabular-nums">
                    {idx + 1}
                  </td>
                  <td className="py-2.5 pr-3">
                    <div className="font-medium text-foreground">{it.name}</div>
                    {it.notes && (
                      <div className="text-xs text-muted-foreground">{it.notes}</div>
                    )}
                  </td>
                  <td className="py-2.5 text-xs text-muted-foreground">
                    {(() => {
                      const sub = getLargeFormatSubCategory(it);
                      const subLbl = getLargeFormatSubCategoryLabel(sub);
                      if (isLargeFormatCategory(it.category) && subLbl) {
                        return `${getDisplayCatalogCategory(it.category)} · ${subLbl}`;
                      }
                      return it.category || '—';
                    })()}
                  </td>
                  <td className="py-2.5 text-xs text-muted-foreground">{it.unit}</td>
                  <td className="py-2.5 text-right font-semibold tabular-nums">
                    {formatMoney(it.unitPrice, currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {(ps.notes || ps.pricingTier !== 'designer') && (
          <div className="border-t border-border pt-4 space-y-2 text-xs text-muted-foreground whitespace-pre-line">
            {ps.pricingTier !== 'designer' && !/printing only/i.test(ps.notes || '') && (
              <p className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 font-medium text-foreground">
                Note: {NON_DESIGNER_PRINTING_NOTE}
              </p>
            )}
            {ps.notes && <p>{ps.notes}</p>}
          </div>
        )}
      </article>

      <ConfirmDialog
        open={confirmDelete}
        title="Delete sample price list?"
        message={`Delete ${ps.sampleNumber} for ${ps.customerName}?`}
        confirmLabel="Delete"
        tone="danger"
        busy={deleting}
        onCancel={() => !deleting && setConfirmDelete(false)}
        onConfirm={() => void handleDelete()}
      />
    </div>
  );
}
