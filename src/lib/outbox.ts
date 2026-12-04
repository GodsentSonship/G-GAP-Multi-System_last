export type OutboxStatus = 'pending' | 'conflict' | 'failed' | 'synced';

export interface OutboxItem {
  id: string;
  kind: 'expense' | 'momo_balance';
  label: string;
  businessName: string;
  payload: Record<string, unknown>;
  status: OutboxStatus;
  error?: string;
  createdAt: string;
}

const STORAGE_KEY = 'ggap-offline-outbox-v1';

export function readOutbox(): OutboxItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OutboxItem[]) : [];
  } catch {
    return [];
  }
}

export function writeOutbox(items: OutboxItem[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    window.dispatchEvent(new Event('ggap-outbox-changed'));
  } catch {
    // ignore storage errors
  }
}

export function enqueueOutbox(item: Omit<OutboxItem, 'id' | 'status' | 'createdAt'>): OutboxItem {
  const next: OutboxItem = {
    ...item,
    id: `obx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    status: 'pending',
    createdAt: new Date().toISOString(),
  };
  const all = readOutbox();
  all.unshift(next);
  writeOutbox(all);
  return next;
}

export function removeOutboxItem(id: string): void {
  writeOutbox(readOutbox().filter((i) => i.id !== id));
}
