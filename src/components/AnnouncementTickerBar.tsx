import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  Megaphone,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { formatDateTime } from '../lib/format';
import type {
  WorkspaceAnnouncementItem,
  WorkspaceAnnouncementsConfig,
  WorkspaceAnnouncementTone,
} from '../types/ggap';

interface DraftAnnouncementRow {
  id: string;
  text: string;
  tone: WorkspaceAnnouncementTone;
  active: boolean;
}

export function AnnouncementsManagerModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { workspace, user, refreshWorkspace, toast } = useApp();
  const isCeo = user?.role === 'ceo';
  const currentConfig: WorkspaceAnnouncementsConfig = workspace?.announcements || {
    label: 'Update',
    speed: 'normal',
    items: [],
  };

  const [label, setLabel] = useState(currentConfig.label || 'Update');
  const [speed, setSpeed] = useState<'slow' | 'normal' | 'fast'>(currentConfig.speed || 'normal');
  const [rows, setRows] = useState<DraftAnnouncementRow[]>([]);
  const [newText, setNewText] = useState('');
  const [newTone, setNewTone] = useState<WorkspaceAnnouncementTone>('normal');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLabel(currentConfig.label || 'Update');
    setSpeed(currentConfig.speed || 'normal');
    setRows(
      (currentConfig.items || []).map((it) => ({
        id: it.id,
        text: it.text,
        tone: it.tone || 'normal',
        active: it.active !== false,
      }))
    );
    setNewText('');
    setNewTone('normal');
  }, [open, currentConfig.label, currentConfig.speed, currentConfig.items]);

  if (!open) return null;

  function addRow() {
    const clean = newText.trim();
    if (!clean) return;
    setRows((prev) => [
      {
        id: `ann-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        text: clean.slice(0, 400),
        tone: newTone,
        active: true,
      },
      ...prev,
    ]);
    setNewText('');
    setNewTone('normal');
  }

  function updateRow(idx: number, patch: Partial<DraftAnnouncementRow>) {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  }

  function moveRow(idx: number, dir: -1 | 1) {
    setRows((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  }

  function deleteRow(idx: number) {
    setRows((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!isCeo) return;
    const pendingTrimmed = newText.trim();
    const combinedRows = pendingTrimmed
      ? [
          {
            id: `ann-${Date.now()}-new`,
            text: pendingTrimmed.slice(0, 400),
            tone: newTone,
            active: true,
          },
          ...rows,
        ]
      : rows;

    const cleanedItems = combinedRows
      .map((r) => ({
        id: r.id,
        text: r.text.trim().slice(0, 400),
        tone: r.tone,
        active: r.active,
      }))
      .filter((r) => r.text.length > 0);

    setSaving(true);
    try {
      await api.updateAnnouncements({
        label: label.trim().slice(0, 24) || 'Update',
        speed,
        items: cleanedItems,
      });
      await refreshWorkspace({ silent: true });
      toast('Announcements updated for the entire workspace.');
      onClose();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  }

  const activeItems = (currentConfig.items || []).filter((i) => i.active);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isCeo ? 'Manage CEO Announcements' : 'Workspace Announcements'}
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[88vh] overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Megaphone className="size-4" />
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-semibold truncate">
                {isCeo ? 'Manage Workspace Announcements' : 'Company Announcements'}
              </h2>
              <p className="text-xs text-muted-foreground truncate">
                {isCeo
                  ? 'Only the CEO can post or update scrolling announcements across the application.'
                  : 'Official updates broadcast by the CEO.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close announcements dialog"
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer"
          >
            <X className="size-4" />
          </button>
        </div>

        {!isCeo ? (
          <div className="flex-1 overflow-y-auto p-5 space-y-3">
            {activeItems.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                There are no active announcements at the moment.
              </p>
            ) : (
              activeItems.map((it) => (
                <div
                  key={it.id}
                  className="rounded-lg border border-border bg-background p-3.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span
                      className={`font-semibold ${
                        it.tone === 'urgent'
                          ? 'text-destructive'
                          : it.tone === 'important'
                            ? 'text-amber-700 dark:text-amber-300'
                            : 'text-primary'
                      }`}
                    >
                      {it.tone === 'urgent'
                        ? 'Urgent Notice'
                        : it.tone === 'important'
                          ? 'Important Update'
                          : 'Announcement'}
                    </span>
                    <span className="tabular-nums">
                      {it.updatedBy} · {formatDateTime(it.updatedAt)}
                    </span>
                  </div>
                  <p className="text-sm text-foreground leading-relaxed">{it.text}</p>
                </div>
              ))
            )}
          </div>
        ) : (
          <form onSubmit={handleSave} className="flex min-h-0 flex-1 flex-col">
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* Ticker Appearance Controls */}
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1 text-xs">
                  <span className="font-medium text-foreground">Frozen Left Label</span>
                  <input
                    value={label}
                    maxLength={24}
                    onChange={(e) => setLabel(e.target.value)}
                    placeholder="Update"
                    className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                  />
                </label>
                <label className="block space-y-1 text-xs">
                  <span className="font-medium text-foreground">Scroll Speed</span>
                  <select
                    value={speed}
                    onChange={(e) =>
                      setSpeed(
                        e.target.value === 'slow' || e.target.value === 'fast'
                          ? e.target.value
                          : 'normal'
                      )
                    }
                    className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                  >
                    <option value="slow">Slow (Easy reading)</option>
                    <option value="normal">Normal</option>
                    <option value="fast">Fast</option>
                  </select>
                </label>
              </div>

              {/* Add New Announcement */}
              <div className="rounded-lg border border-border bg-muted/30 p-3.5 space-y-2.5">
                <div className="text-xs font-semibold text-foreground">Post New Announcement</div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    value={newText}
                    maxLength={400}
                    onChange={(e) => setNewText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addRow();
                      }
                    }}
                    placeholder="Type a message to scroll across staff screens..."
                    className="h-10 flex-1 rounded-md border border-input bg-background px-3 text-sm"
                  />
                  <select
                    value={newTone}
                    onChange={(e) =>
                      setNewTone(
                        e.target.value === 'important' || e.target.value === 'urgent'
                          ? e.target.value
                          : 'normal'
                      )
                    }
                    className="h-10 rounded-md border border-input bg-background px-2.5 text-xs font-medium"
                  >
                    <option value="normal">Normal</option>
                    <option value="important">Important</option>
                    <option value="urgent">Urgent</option>
                  </select>
                  <button
                    type="button"
                    onClick={addRow}
                    disabled={!newText.trim()}
                    className="inline-flex h-10 items-center justify-center gap-1.5 rounded-md bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Plus className="size-3.5" />
                    Add
                  </button>
                </div>
              </div>

              {/* Existing Announcements */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span className="font-semibold text-foreground">
                    Announcements ({rows.filter((r) => r.active).length} active / {rows.length} total)
                  </span>
                  <span>Re-order or toggle visibility</span>
                </div>

                {rows.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
                    No announcements added yet. Add one above and click Save &amp; Broadcast.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {rows.map((row, idx) => (
                      <div
                        key={row.id}
                        className={`rounded-lg border p-3 space-y-2 transition-colors ${
                          row.active
                            ? 'border-border bg-background'
                            : 'border-border/60 bg-muted/40 opacity-75'
                        }`}
                      >
                        <textarea
                          rows={2}
                          maxLength={400}
                          value={row.text}
                          onChange={(e) => updateRow(idx, { text: e.target.value })}
                          className="w-full resize-none rounded-md border border-input bg-card px-2.5 py-2 text-sm"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <select
                              value={row.tone}
                              onChange={(e) =>
                                updateRow(idx, {
                                  tone:
                                    e.target.value === 'important' || e.target.value === 'urgent'
                                      ? e.target.value
                                      : 'normal',
                                })
                              }
                              className="h-8 rounded-md border border-input bg-card px-2 text-xs"
                            >
                              <option value="normal">Normal</option>
                              <option value="important">Important</option>
                              <option value="urgent">Urgent</option>
                            </select>
                            <button
                              type="button"
                              onClick={() => updateRow(idx, { active: !row.active })}
                              className={`inline-flex h-8 items-center gap-1 rounded-md border px-2.5 text-xs font-medium cursor-pointer whitespace-nowrap ${
                                row.active
                                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                  : 'border-border bg-secondary text-muted-foreground'
                              }`}
                            >
                              {row.active ? (
                                <>
                                  <Eye className="size-3.5" />
                                  Shown
                                </>
                              ) : (
                                <>
                                  <EyeOff className="size-3.5" />
                                  Hidden
                                </>
                              )}
                            </button>
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveRow(idx, -1)}
                              aria-label="Move announcement up"
                              className="inline-flex size-8 items-center justify-center rounded-md border border-border bg-card text-muted-foreground hover:bg-secondary disabled:opacity-40 cursor-pointer"
                            >
                              <ArrowUp className="size-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === rows.length - 1}
                              onClick={() => moveRow(idx, 1)}
                              aria-label="Move announcement down"
                              className="inline-flex size-8 items-center justify-center rounded-md border border-border bg-card text-muted-foreground hover:bg-secondary disabled:opacity-40 cursor-pointer"
                            >
                              <ArrowDown className="size-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteRow(idx)}
                              aria-label="Delete announcement"
                              className="inline-flex size-8 items-center justify-center rounded-md border border-border bg-card text-destructive hover:bg-destructive/10 cursor-pointer"
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-border bg-muted/20 px-5 py-3.5">
              <span className="text-[11px] text-muted-foreground truncate">
                {currentConfig.updatedAt
                  ? `Last updated by ${currentConfig.updatedBy || 'CEO'} · ${formatDateTime(currentConfig.updatedAt)}`
                  : 'Visible to all workspace users'}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onClose}
                  className="h-9 rounded-md border border-border bg-card px-3.5 text-xs font-medium hover:bg-secondary cursor-pointer whitespace-nowrap"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="h-9 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  {saving ? 'Saving...' : 'Save & Broadcast'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export function AnnouncementTickerBar() {
  const { workspace, user } = useApp();
  const [modalOpen, setModalOpen] = useState(false);

  const isCeo = user?.role === 'ceo';
  const config = workspace?.announcements;
  const label = (config?.label || 'Update').trim() || 'Update';
  const speed = config?.speed || 'normal';

  const activeItems: WorkspaceAnnouncementItem[] = useMemo(
    () => (config?.items || []).filter((item) => item && item.active && item.text.trim()),
    [config?.items]
  );

  const displayItems: WorkspaceAnnouncementItem[] = useMemo(() => {
    if (activeItems.length > 0) return activeItems;
    if (!isCeo) return [];
    return [
      {
        id: 'placeholder-ceo',
        text: 'No active announcement posted. Click Edit to broadcast an update to your team.',
        tone: 'normal',
        active: true,
        updatedAt: '',
        updatedBy: '',
      },
    ];
  }, [activeItems, isCeo]);

  const totalChars = useMemo(
    () => displayItems.reduce((sum, it) => sum + it.text.length + 12, 0),
    [displayItems]
  );

  const durationSeconds = useMemo(() => {
    const rate = speed === 'slow' ? 0.34 : speed === 'fast' ? 0.16 : 0.24;
    const minSec = speed === 'slow' ? 22 : speed === 'fast' ? 11 : 16;
    return Math.min(110, Math.max(minSec, Math.round(totalChars * rate)));
  }, [totalChars, speed]);

  const trackKey = useMemo(
    () => `${speed}-${displayItems.map((i) => `${i.id}:${i.tone}:${i.text}`).join('|')}`,
    [speed, displayItems]
  );

  if (displayItems.length === 0) {
    return null;
  }

  return (
    <>
      <div
        role="region"
        aria-label="CEO Announcements"
        className="no-print flex h-9 min-w-0 items-stretch overflow-hidden border-b border-border bg-secondary/75 dark:bg-card/90 text-foreground"
      >
        {/* Frozen left label */}
        <div className="relative z-10 flex shrink-0 items-center gap-1.5 border-r border-border bg-primary px-3 sm:px-3.5 text-xs font-bold tracking-wide text-primary-foreground select-none whitespace-nowrap">
          <Megaphone className="size-3.5 shrink-0" />
          <span>{label}</span>
        </div>

        {/* Animated right-to-left announcement stream */}
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          title={isCeo ? 'Click to view or update announcements' : 'Click to read full announcements'}
          className="announcement-marquee-viewport relative flex min-w-0 flex-1 items-center overflow-hidden text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
        >
          <span
            key={trackKey}
            style={{ animationDuration: `${durationSeconds}s` }}
            className="announcement-marquee-track text-xs font-medium text-foreground"
          >
            {displayItems.map((item, idx) => (
              <span key={item.id} className="inline-flex items-center">
                {idx > 0 && (
                  <span aria-hidden="true" className="mx-5 text-muted-foreground select-none">
                    •
                  </span>
                )}
                {item.tone === 'urgent' && (
                  <span className="mr-1.5 inline-flex items-center gap-1 font-bold text-destructive">
                    <AlertTriangle className="size-3 shrink-0" />
                    Urgent:
                  </span>
                )}
                {item.tone === 'important' && (
                  <span className="mr-1.5 font-bold text-amber-700 dark:text-amber-300">
                    Important:
                  </span>
                )}
                <span>{item.text}</span>
              </span>
            ))}
          </span>
        </button>

        {/* CEO-only Edit trigger frozen on the right */}
        {isCeo && (
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="relative z-10 inline-flex shrink-0 items-center gap-1.5 border-l border-border bg-card px-2.5 sm:px-3 text-xs font-semibold text-primary hover:bg-secondary whitespace-nowrap cursor-pointer"
          >
            <Pencil className="size-3 shrink-0" />
            <span>{activeItems.length > 0 ? 'Edit' : 'Post'}</span>
          </button>
        )}
      </div>

      <AnnouncementsManagerModal open={modalOpen} onClose={() => setModalOpen(false)} />
    </>
  );
}
