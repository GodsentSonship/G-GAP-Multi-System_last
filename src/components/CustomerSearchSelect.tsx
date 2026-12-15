import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, UserPlus, X } from 'lucide-react';
import type { Customer } from '../types/ggap';

export interface CustomerSearchSelectProps {
  customers: Customer[];
  value: string;
  disabled?: boolean;
  allowNewInline?: boolean;
  walkInLabel?: string;
  walkInSubLabel?: string;
  newCustomerLabel?: string;
  placeholder?: string;
  onChange: (nextCustomerId: string, matchedCustomer?: Customer) => void;
  onSearchTextChange?: (text: string) => void;
  onCreateWithName?: (prefillName: string) => void;
}

export function CustomerSearchSelect({
  customers,
  value,
  disabled = false,
  allowNewInline = true,
  walkInLabel = 'Walk-in / Prospective Customer',
  walkInSubLabel = 'One-off customer without saving to directory',
  newCustomerLabel = 'New customer',
  placeholder = 'Type customer name or phone to search...',
  onChange,
  onSearchTextChange,
  onCreateWithName,
}: CustomerSearchSelectProps) {
  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === value),
    [customers, value]
  );

  const displayLabel = useMemo(() => {
    if (value === 'walk-in') return walkInLabel;
    if (value === 'new-inline') return '+ Enter new customer (auto-save to customer list)';
    if (selectedCustomer) {
      return `${selectedCustomer.name}${selectedCustomer.phone ? ` (${selectedCustomer.phone})` : ''}`;
    }
    return '';
  }, [value, selectedCustomer, walkInLabel]);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState(displayLabel);
  const [activeIdx, setActiveIdx] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      setQuery(displayLabel);
    }
  }, [displayLabel, open]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const searchTerm = open && query === displayLabel ? '' : query.trim();

  const matchingCustomers = useMemo(() => {
    const q = searchTerm.toLowerCase();
    const sortedAll = [...customers].sort((a, b) => a.name.localeCompare(b.name));
    if (!q) return sortedAll.slice(0, 80);
    const terms = q.split(/\s+/).filter(Boolean);
    return sortedAll
      .filter((c) => {
        const haystack = `${c.name} ${c.phone || ''} ${c.email || ''} ${c.customerType || ''}`.toLowerCase();
        return terms.every((t) => haystack.includes(t));
      })
      .sort((a, b) => {
        const aName = a.name.toLowerCase();
        const bName = b.name.toLowerCase();
        const aWordStarts = aName.split(/\s+/).some((w) => w.startsWith(q));
        const bWordStarts = bName.split(/\s+/).some((w) => w.startsWith(q));
        const aScore = aName.startsWith(q) ? 0 : aWordStarts ? 1 : aName.includes(q) ? 2 : 3;
        const bScore = bName.startsWith(q) ? 0 : bWordStarts ? 1 : bName.includes(q) ? 2 : 3;
        if (aScore !== bScore) return aScore - bScore;
        return aName.localeCompare(bName);
      })
      .slice(0, 80);
  }, [customers, searchTerm]);

  type OptionEntry =
    | { kind: 'special'; id: 'walk-in' | 'new-inline'; label: string; sub: string }
    | { kind: 'customer'; customer: Customer };

  const options = useMemo<OptionEntry[]>(() => {
    const list: OptionEntry[] = [];
    const qLower = searchTerm.toLowerCase();
    if (!qLower || walkInLabel.toLowerCase().includes(qLower) || 'walk-in'.includes(qLower)) {
      list.push({
        kind: 'special',
        id: 'walk-in',
        label: walkInLabel,
        sub: walkInSubLabel,
      });
    }
    if (!qLower && allowNewInline) {
      list.push({
        kind: 'special',
        id: 'new-inline',
        label: '+ Enter new customer (auto-save to customer list)',
        sub: 'Fill customer details below',
      });
    }
    for (const c of matchingCustomers) {
      list.push({ kind: 'customer', customer: c });
    }
    return list;
  }, [matchingCustomers, searchTerm, walkInLabel, walkInSubLabel, allowNewInline]);

  useEffect(() => {
    setActiveIdx(0);
  }, [searchTerm, open]);

  function pickOption(opt: OptionEntry) {
    if (opt.kind === 'special') {
      onChange(opt.id);
      if (opt.id === 'walk-in') {
        onSearchTextChange?.('');
      }
      setOpen(false);
    } else {
      onChange(opt.customer.id, opt.customer);
      onSearchTextChange?.('');
      setOpen(false);
    }
  }

  function handleClear() {
    setQuery('');
    onSearchTextChange?.('');
    setOpen(true);
    setActiveIdx(0);
    inputRef.current?.focus();
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (disabled) return;
    if (!open && (e.key === 'ArrowDown' || e.key === 'Enter')) {
      setOpen(true);
      return;
    }
    if (!open) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((prev) => (options.length ? (prev + 1) % options.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((prev) =>
        options.length ? (prev - 1 + options.length) % options.length : 0
      );
    } else if (e.key === 'Enter') {
      if (options[activeIdx]) {
        e.preventDefault();
        pickOption(options[activeIdx]);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      setQuery(displayLabel);
    }
  }

  return (
    <div ref={containerRef} className="relative w-full">
      <div className="relative flex items-center">
        <Search className="pointer-events-none absolute left-3 size-3.5 text-muted-foreground" />
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          disabled={disabled}
          aria-expanded={open}
          aria-autocomplete="list"
          placeholder={placeholder}
          value={open ? (query === displayLabel ? '' : query) : query}
          onFocus={() => {
            if (disabled) return;
            setQuery('');
            onSearchTextChange?.('');
            setOpen(true);
          }}
          onChange={(e) => {
            if (disabled) return;
            const nextVal = e.target.value;
            setQuery(nextVal);
            onSearchTextChange?.(nextVal);
            if (!open) setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          className="h-10 w-full rounded-md border border-input bg-background pl-9 pr-14 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary disabled:opacity-60 disabled:cursor-not-allowed"
        />
        {!disabled && (
          <div className="absolute right-1.5 flex items-center gap-0.5">
            {(open ? query : value !== 'walk-in') && (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleClear}
                aria-label="Clear customer search"
                className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
              >
                <X className="size-3.5" />
              </button>
            )}
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                if (open) {
                  setOpen(false);
                } else {
                  setQuery('');
                  onSearchTextChange?.('');
                  setOpen(true);
                  inputRef.current?.focus();
                }
              }}
              aria-label="Toggle customer list"
              className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
            >
              <ChevronDown
                className={`size-4 transition-transform ${open ? 'rotate-180' : ''}`}
              />
            </button>
          </div>
        )}
      </div>

      {open && !disabled && (
        <div
          role="listbox"
          className="absolute left-0 right-0 top-full z-50 mt-1 max-h-72 overflow-y-auto rounded-md border border-border bg-popover text-popover-foreground shadow-lg"
        >
          {options.length === 0 ? (
            <div className="px-3 py-3 text-center text-xs text-muted-foreground space-y-2">
              <p>No customer matching &ldquo;{searchTerm}&rdquo;.</p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {onCreateWithName && (
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      const typed = searchTerm;
                      setOpen(false);
                      onCreateWithName(typed);
                    }}
                    className="inline-flex items-center gap-1 rounded-md border border-primary/35 bg-primary/10 px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-primary/15 cursor-pointer"
                  >
                    <UserPlus className="size-3.5" />
                    {newCustomerLabel}: &ldquo;{searchTerm}&rdquo;
                  </button>
                )}
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onChange('walk-in');
                    onSearchTextChange?.('');
                    setOpen(false);
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-muted cursor-pointer"
                >
                  Use Walk-in
                </button>
              </div>
            </div>
          ) : (
            <>
              <ul className="py-1">
                {options.map((opt, idx) => {
                  const isHighlighted = idx === activeIdx;
                  if (opt.kind === 'special') {
                    const isSelected = value === opt.id;
                    return (
                      <li key={opt.id} role="option" aria-selected={isSelected}>
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onMouseEnter={() => setActiveIdx(idx)}
                          onClick={() => pickOption(opt)}
                          className={`flex w-full items-center justify-between gap-2 border-b border-border/50 px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                            isHighlighted
                              ? 'bg-primary/10 text-foreground'
                              : isSelected
                              ? 'bg-muted/70 text-foreground'
                              : 'hover:bg-muted/60 text-foreground'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="font-medium text-primary">{opt.label}</div>
                            <div className="text-[11px] text-muted-foreground">{opt.sub}</div>
                          </div>
                          {isSelected && <Check className="size-3.5 shrink-0 text-primary" />}
                        </button>
                      </li>
                    );
                  }

                  const c = opt.customer;
                  const isSelected = value === c.id;
                  const isDesignerCust = c.customerType?.toLowerCase() === 'designer';
                  return (
                    <li key={c.id} role="option" aria-selected={isSelected}>
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onMouseEnter={() => setActiveIdx(idx)}
                        onClick={() => pickOption(opt)}
                        className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                          isHighlighted
                            ? 'bg-primary/10 text-foreground'
                            : isSelected
                            ? 'bg-muted/70 text-foreground'
                            : 'hover:bg-muted/60 text-foreground'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-medium truncate">{c.name}</span>
                            {isDesignerCust && (
                              <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                                Designer
                              </span>
                            )}
                            {c.isBlacklisted && (
                              <span className="rounded bg-destructive/15 px-1.5 py-0.5 text-[10px] font-semibold text-destructive">
                                BLACKLISTED
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-muted-foreground truncate">
                            {[c.phone, c.email].filter(Boolean).join(' · ') || 'No phone on file'}
                          </div>
                        </div>
                        {isSelected && <Check className="size-3.5 shrink-0 text-primary" />}
                      </button>
                    </li>
                  );
                })}
              </ul>
              {searchTerm && onCreateWithName && (
                <div className="border-t border-border bg-muted/30 px-3 py-2">
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      const typed = searchTerm;
                      setOpen(false);
                      onCreateWithName(typed);
                    }}
                    className="flex w-full items-center justify-center gap-1.5 rounded-md border border-primary/35 bg-primary/10 px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-primary/15 cursor-pointer"
                  >
                    <UserPlus className="size-3.5" />
                    + {newCustomerLabel}: &ldquo;{searchTerm}&rdquo;
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
