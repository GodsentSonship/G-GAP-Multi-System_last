import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Plus, Search, X } from 'lucide-react';
import type { CatalogItem } from '../types/ggap';
import {
  getEffectiveItemPrice,
  getLargeFormatSubCategory,
  getLargeFormatSubCategoryLabel,
  isLargeFormatCategory,
} from '../lib/catalog';
import { formatMoney } from '../lib/format';

function filterCatalogItems(items: CatalogItem[], rawQuery: string): CatalogItem[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return items.slice(0, 50);
  const terms = q.split(/\s+/).filter(Boolean);
  return items
    .filter((it) => {
      const subLabel = getLargeFormatSubCategoryLabel(getLargeFormatSubCategory(it));
      const haystack = [
        it.name,
        it.code,
        it.category || '',
        it.subCategory || '',
        subLabel,
        it.kind || '',
        it.material || '',
        it.unit || '',
      ]
        .join(' ')
        .toLowerCase();
      return terms.every((t) => haystack.includes(t));
    })
    .sort((a, b) => {
      const aName = a.name.toLowerCase();
      const bName = b.name.toLowerCase();
      const aStarts = aName.startsWith(q) ? 0 : aName.includes(q) ? 1 : 2;
      const bStarts = bName.startsWith(q) ? 0 : bName.includes(q) ? 1 : 2;
      if (aStarts !== bStarts) return aStarts - bStarts;
      return aName.localeCompare(bName);
    })
    .slice(0, 50);
}

function renderItemMeta(it: CatalogItem): string {
  const isLF = isLargeFormatCategory(it.category);
  const subLabel = getLargeFormatSubCategoryLabel(getLargeFormatSubCategory(it));
  const hasDims = Boolean(isLF && it.length && it.breadth);
  const parts: string[] = [];
  if (it.code) parts.push(it.code);
  if (isLF) {
    const catLabel = subLabel ? `Large Format · ${subLabel}` : 'Large Format';
    parts.push(
      hasDims
        ? `${it.length}×${it.breadth} ${it.dimensionUnit || 'ft'} · ${catLabel}`
        : `${catLabel} / sq.ft`
    );
  } else if (it.category) {
    parts.push(it.category);
  }
  return parts.join(' · ');
}

interface CatalogItemSearchProps {
  items: CatalogItem[];
  selectedItemId: string | null | undefined;
  pricingTier: 'standard' | 'designer';
  currency: string;
  onSelect: (itemId: string) => void;
  onCreateNew?: () => void;
  newItemLabel?: string;
  placeholder?: string;
  compact?: boolean;
}

export function CatalogItemSearch({
  items,
  selectedItemId,
  pricingTier,
  currency,
  onSelect,
  onCreateNew,
  newItemLabel = 'New Item',
  placeholder = 'Search product or service by name...',
  compact = false,
}: CatalogItemSearchProps) {
  const selectedItem = useMemo(
    () => (selectedItemId ? items.find((i) => i.id === selectedItemId) : undefined),
    [items, selectedItemId]
  );

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState(selectedItem?.name || '');
  const [activeIdx, setActiveIdx] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      setQuery(selectedItem?.name || '');
    }
  }, [selectedItem?.id, selectedItem?.name, open]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const searchTerm = open && selectedItem && query === selectedItem.name ? '' : query;
  const filtered = useMemo(() => filterCatalogItems(items, searchTerm), [items, searchTerm]);

  useEffect(() => {
    setActiveIdx(0);
  }, [searchTerm, open]);

  function handlePick(item: CatalogItem) {
    onSelect(item.id);
    setQuery(item.name);
    setOpen(false);
  }

  function handleClear() {
    setQuery('');
    setOpen(true);
    setActiveIdx(0);
    inputRef.current?.focus();
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!open && (e.key === 'ArrowDown' || e.key === 'Enter')) {
      setOpen(true);
      return;
    }
    if (!open) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((prev) => (filtered.length ? (prev + 1) % filtered.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((prev) =>
        filtered.length ? (prev - 1 + filtered.length) % filtered.length : 0
      );
    } else if (e.key === 'Enter') {
      if (filtered[activeIdx]) {
        e.preventDefault();
        handlePick(filtered[activeIdx]);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      setQuery(selectedItem?.name || '');
    }
  }

  return (
    <div ref={containerRef} className="relative w-full">
      <div className="relative flex items-center">
        <Search className="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground" />
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          placeholder={placeholder}
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!open) setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          className={`${
            compact ? 'h-9 text-xs' : 'h-10 text-sm'
          } w-full rounded-md border border-input bg-background pl-8 pr-14 outline-none focus:border-primary focus:ring-1 focus:ring-primary`}
        />
        <div className="absolute right-1.5 flex items-center gap-0.5">
          {query && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={handleClear}
              aria-label="Clear item search"
              className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
            >
              <X className="size-3.5" />
            </button>
          )}
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setOpen((prev) => !prev);
              if (!open) inputRef.current?.focus();
            }}
            aria-label="Toggle product and service list"
            className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
          >
            <ChevronDown
              className={`size-3.5 transition-transform ${open ? 'rotate-180' : ''}`}
            />
          </button>
        </div>
      </div>

      {open && (
        <div
          role="listbox"
          className="absolute left-0 right-0 top-full z-50 mt-1 max-h-64 overflow-y-auto rounded-md border border-border bg-popover text-popover-foreground shadow-lg"
        >
          {filtered.length === 0 ? (
            <div className="px-3 py-3 text-center text-xs text-muted-foreground space-y-2">
              <p>
                {items.length === 0
                  ? 'No saved products or services yet.'
                  : `No items matching "${query.trim()}".`}
              </p>
              {onCreateNew && (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setOpen(false);
                    onCreateNew();
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-primary/30 px-2.5 py-1 text-xs font-medium text-primary hover:bg-primary/5 cursor-pointer"
                >
                  <Plus className="size-3" />
                  {newItemLabel}
                </button>
              )}
            </div>
          ) : (
            <ul className="py-1">
              {filtered.map((it, i) => {
                const effPrice = getEffectiveItemPrice(it, pricingTier);
                const isLF = isLargeFormatCategory(it.category);
                const hasDims = Boolean(isLF && it.length && it.breadth);
                const isSelected = it.id === selectedItemId;
                const isHighlighted = i === activeIdx;
                const meta = renderItemMeta(it);
                return (
                  <li key={it.id} role="option" aria-selected={isSelected}>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onMouseEnter={() => setActiveIdx(i)}
                      onClick={() => handlePick(it)}
                      className={`flex w-full items-start justify-between gap-3 px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                        isHighlighted
                          ? 'bg-primary/10 text-foreground'
                          : isSelected
                          ? 'bg-muted/70 text-foreground'
                          : 'hover:bg-muted/60 text-foreground'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-medium truncate">
                          {it.name}
                          {isSelected && (
                            <span className="ml-1.5 text-[10px] font-semibold text-primary">
                              Selected
                            </span>
                          )}
                        </div>
                        {meta && (
                          <div className="text-[11px] text-muted-foreground truncate">
                            {meta}
                          </div>
                        )}
                      </div>
                      <div className="shrink-0 text-right font-semibold tabular-nums text-foreground">
                        {formatMoney(effPrice, currency)}
                        {isLF && !hasDims && (
                          <span className="block text-[10px] font-normal text-muted-foreground">
                            /sq.ft
                          </span>
                        )}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

interface ItemDescriptionAutocompleteProps {
  value: string;
  onChange: (value: string) => void;
  items: CatalogItem[];
  pricingTier: 'standard' | 'designer';
  currency: string;
  onSelectCatalogItem: (itemId: string) => void;
  placeholder?: string;
  className?: string;
  required?: boolean;
  enableSuggestions: boolean;
}

export function ItemDescriptionAutocomplete({
  value,
  onChange,
  items,
  pricingTier,
  currency,
  onSelectCatalogItem,
  placeholder = 'Type item name to search or enter custom description...',
  className = 'h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm',
  required = true,
  enableSuggestions,
}: ItemDescriptionAutocompleteProps) {
  const [open, setOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const suggestions = useMemo(() => {
    if (!enableSuggestions || items.length === 0) return [];
    const trimmed = value.trim();
    if (!trimmed) return items.slice(0, 12);
    return filterCatalogItems(items, trimmed).slice(0, 12);
  }, [enableSuggestions, items, value]);

  useEffect(() => {
    setActiveIdx(-1);
  }, [value, open]);

  const showDropdown = enableSuggestions && open && suggestions.length > 0;

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!showDropdown) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((prev) => (prev + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
    } else if (e.key === 'Enter' && activeIdx >= 0 && suggestions[activeIdx]) {
      e.preventDefault();
      onSelectCatalogItem(suggestions[activeIdx].id);
      setOpen(false);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  }

  return (
    <div ref={containerRef} className="relative w-full">
      <div className="relative flex items-center">
        {enableSuggestions && items.length > 0 && (
          <Search className="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground" />
        )}
        <input
          required={required}
          placeholder={placeholder}
          value={value}
          onFocus={() => {
            if (enableSuggestions && items.length > 0) setOpen(true);
          }}
          onChange={(e) => {
            onChange(e.target.value);
            if (enableSuggestions && items.length > 0) setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          className={`${className} ${enableSuggestions && items.length > 0 ? 'pl-8' : ''}`}
        />
      </div>

      {showDropdown && (
        <div
          role="listbox"
          className="absolute left-0 right-0 top-full z-50 mt-1 max-h-60 overflow-y-auto rounded-md border border-border bg-popover text-popover-foreground shadow-lg"
        >
          <div className="border-b border-border/60 bg-muted/40 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            {value.trim()
              ? `Matching products & services (${suggestions.length})`
              : 'Saved products & services — click to select or keep typing'}
          </div>
          <ul className="py-1">
            {suggestions.map((it, i) => {
              const effPrice = getEffectiveItemPrice(it, pricingTier);
              const isLF = isLargeFormatCategory(it.category);
              const hasDims = Boolean(isLF && it.length && it.breadth);
              const meta = renderItemMeta(it);
              return (
                <li key={it.id} role="option" aria-selected={i === activeIdx}>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseEnter={() => setActiveIdx(i)}
                    onClick={() => {
                      onSelectCatalogItem(it.id);
                      setOpen(false);
                    }}
                    className={`flex w-full items-start justify-between gap-3 px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                      i === activeIdx
                        ? 'bg-primary/10 text-foreground'
                        : 'hover:bg-muted/60 text-foreground'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-medium truncate">{it.name}</div>
                      {meta && (
                        <div className="text-[11px] text-muted-foreground truncate">
                          {meta}
                        </div>
                      )}
                    </div>
                    <div className="shrink-0 text-right font-semibold tabular-nums">
                      {formatMoney(effPrice, currency)}
                      {isLF && !hasDims && (
                        <span className="block text-[10px] font-normal text-muted-foreground">
                          /sq.ft
                        </span>
                      )}
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
