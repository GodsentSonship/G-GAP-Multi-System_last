import fs from 'node:fs';
import path from 'node:path';
import QRCode from 'qrcode';
import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  useMultiFileAuthState,
  type WASocket,
} from '@whiskeysockets/baileys';
import type { WhatsappSessionStatus } from '../src/types/ggap.ts';

const WA_SESSIONS_ROOT = path.resolve(process.cwd(), 'data', 'wa-sessions');

interface ManagedSession {
  businessId: string;
  sock: WASocket | null;
  state: WhatsappSessionStatus['state'];
  qrCodeDataUrl: string | null;
  pairingCode: string | null;
  linkedPhone?: string;
  linkedName?: string;
  lastConnectedAt?: string;
  lastError?: string;
  reconnectAttempts: number;
  reconnectTimer: ReturnType<typeof setTimeout> | null;
  connectingPromise: Promise<WhatsappSessionStatus> | null;
  manualDisconnect: boolean;
  onConnected?: (info: { phone: string; name?: string }) => void;
  onLoggedOut?: () => void;
}

const sessions = new Map<string, ManagedSession>();

const silentLogger = {
  level: 'silent',
  trace: () => {},
  debug: () => {},
  info: () => {},
  warn: () => {},
  error: () => {},
  fatal: () => {},
  child: () => silentLogger,
};

function sanitizeBusinessId(businessId: string): string {
  return String(businessId || '').replace(/[^a-zA-Z0-9_-]/g, '');
}

function getSessionDir(businessId: string): string {
  const safeId = sanitizeBusinessId(businessId);
  if (!safeId) throw new Error('Invalid business ID for WhatsApp session.');
  return path.join(WA_SESSIONS_ROOT, safeId);
}

function hasSavedCreds(businessId: string): boolean {
  try {
    const credsFile = path.join(getSessionDir(businessId), 'creds.json');
    return fs.existsSync(credsFile);
  } catch {
    return false;
  }
}

export function normalizeWhatsappDigits(raw: string): string {
  let digits = String(raw || '').replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('0') && digits.length >= 9 && digits.length <= 10) {
    digits = `233${digits.slice(1)}`;
  }
  return digits;
}

function extractJidPhone(jid?: string): string {
  if (!jid) return '';
  return String(jid).split('@')[0].split(':')[0].replace(/\D/g, '');
}

function getOrCreateEntry(businessId: string): ManagedSession {
  const safeId = sanitizeBusinessId(businessId);
  let entry = sessions.get(safeId);
  if (!entry) {
    entry = {
      businessId: safeId,
      sock: null,
      state: 'disconnected',
      qrCodeDataUrl: null,
      pairingCode: null,
      reconnectAttempts: 0,
      reconnectTimer: null,
      connectingPromise: null,
      manualDisconnect: false,
    };
    sessions.set(safeId, entry);
  }
  return entry;
}

export function getWhatsappSessionStatus(businessId: string): WhatsappSessionStatus {
  const safeId = sanitizeBusinessId(businessId);
  const entry = safeId ? sessions.get(safeId) : undefined;
  return {
    businessId: safeId || businessId,
    state: entry?.state || 'disconnected',
    qrCodeDataUrl: entry?.qrCodeDataUrl ?? null,
    pairingCode: entry?.pairingCode ?? null,
    linkedPhone: entry?.linkedPhone,
    linkedName: entry?.linkedName,
    lastConnectedAt: entry?.lastConnectedAt,
    lastError: entry?.lastError,
    hasSavedAuth: safeId ? hasSavedCreds(safeId) : false,
  };
}

function cleanupSocketOnly(entry: ManagedSession) {
  if (entry.reconnectTimer) {
    clearTimeout(entry.reconnectTimer);
    entry.reconnectTimer = null;
  }
  if (entry.sock) {
    try {
      entry.sock.ev.removeAllListeners('connection.update');
      entry.sock.ev.removeAllListeners('creds.update');
      void entry.sock.end(undefined);
    } catch {
      // ignore socket teardown error
    }
    entry.sock = null;
  }
}

export async function startWhatsappSession(
  businessId: string,
  options?: {
    resetAuth?: boolean;
    pairPhone?: string;
    onConnected?: (info: { phone: string; name?: string }) => void;
    onLoggedOut?: () => void;
  }
): Promise<WhatsappSessionStatus> {
  const safeId = sanitizeBusinessId(businessId);
  if (!safeId) throw new Error('Invalid business ID.');
  const entry = getOrCreateEntry(safeId);

  if (options?.onConnected) entry.onConnected = options.onConnected;
  if (options?.onLoggedOut) entry.onLoggedOut = options.onLoggedOut;

  const pairDigits = options?.pairPhone ? normalizeWhatsappDigits(options.pairPhone) : '';
  if (options?.pairPhone && (pairDigits.length < 10 || pairDigits.length > 15)) {
    throw new Error('Enter a valid WhatsApp phone number (e.g. 0551234567 or 233551234567).');
  }

  if (entry.state === 'connected' && entry.sock && !options?.resetAuth && !pairDigits) {
    return getWhatsappSessionStatus(safeId);
  }

  if (entry.connectingPromise && !options?.resetAuth && !pairDigits) {
    return entry.connectingPromise;
  }

  const runConnect = async (): Promise<WhatsappSessionStatus> => {
    entry.manualDisconnect = false;
    cleanupSocketOnly(entry);

    const sessionDir = getSessionDir(safeId);
    if (options?.resetAuth || pairDigits || entry.state === 'logged_out') {
      fs.rmSync(sessionDir, { recursive: true, force: true });
      entry.qrCodeDataUrl = null;
      entry.pairingCode = null;
      entry.linkedPhone = undefined;
      entry.linkedName = undefined;
    }
    fs.mkdirSync(sessionDir, { recursive: true });

    entry.state = 'connecting';
    entry.lastError = undefined;
    if (!pairDigits) {
      entry.pairingCode = null;
    }

    const { state, saveCreds } = await useMultiFileAuthState(sessionDir);
    let version: [number, number, number] = [2, 3000, 1027934701];
    try {
      const latest = await fetchLatestBaileysVersion();
      if (Array.isArray(latest?.version) && latest.version.length === 3) {
        version = latest.version as [number, number, number];
      }
    } catch {
      // use fallback WA Web version
    }

    const sock = makeWASocket({
      version,
      auth: {
        creds: state.creds,
        keys: makeCacheableSignalKeyStore(state.keys, silentLogger as never),
      },
      logger: silentLogger as never,
      browser: Browsers.ubuntu("G'GAP Business"),
      printQRInTerminal: false,
      syncFullHistory: false,
      markOnlineOnConnect: false,
      connectTimeoutMs: 25000,
    });
    entry.sock = sock;

    sock.ev.on('creds.update', () => {
      void saveCreds().catch(() => {});
    });

    let settled = false;
    let resolveInitial!: (status: WhatsappSessionStatus) => void;
    const initialPromise = new Promise<WhatsappSessionStatus>((resolve) => {
      resolveInitial = resolve;
    });
    const finishInitial = () => {
      if (!settled) {
        settled = true;
        resolveInitial(getWhatsappSessionStatus(safeId));
      }
    };

    const waitTimer = setTimeout(() => {
      finishInitial();
    }, 11000);

    let pairingRequested = false;

    sock.ev.on('connection.update', (update) => {
      void (async () => {
        if (entry.sock !== sock) return;

        if (pairDigits && !pairingRequested && !state.creds.registered && (update.qr || update.connection === 'connecting')) {
          pairingRequested = true;
          try {
            await new Promise((r) => setTimeout(r, 900));
            if (entry.sock !== sock) return;
            const rawCode = await sock.requestPairingCode(pairDigits);
            const cleanCode = String(rawCode || '').trim();
            entry.pairingCode =
              cleanCode.length === 8
                ? `${cleanCode.slice(0, 4)}-${cleanCode.slice(4)}`
                : cleanCode;
            entry.state = 'qr';
            clearTimeout(waitTimer);
            finishInitial();
          } catch (err) {
            entry.lastError = `Pairing code error: ${(err as Error).message || 'Could not generate pairing code.'}`;
            entry.state = 'error';
            clearTimeout(waitTimer);
            finishInitial();
          }
        }

        if (update.qr && !pairDigits) {
          try {
            entry.qrCodeDataUrl = await QRCode.toDataURL(update.qr, {
              width: 260,
              margin: 2,
              color: { dark: '#0f172a', light: '#ffffff' },
            });
            entry.state = 'qr';
            entry.lastError = undefined;
            clearTimeout(waitTimer);
            finishInitial();
          } catch (err) {
            entry.lastError = `QR render error: ${(err as Error).message}`;
          }
        }

        if (update.connection === 'open') {
          entry.state = 'connected';
          entry.qrCodeDataUrl = null;
          entry.pairingCode = null;
          entry.lastError = undefined;
          entry.reconnectAttempts = 0;
          entry.linkedPhone = extractJidPhone(sock.user?.id) || entry.linkedPhone;
          entry.linkedName = sock.user?.name || entry.linkedName;
          entry.lastConnectedAt = new Date().toISOString();
          clearTimeout(waitTimer);
          entry.onConnected?.({
            phone: entry.linkedPhone || '',
            name: entry.linkedName,
          });
          finishInitial();
        }

        if (update.connection === 'close') {
          clearTimeout(waitTimer);
          const boom = update.lastDisconnect?.error as { output?: { statusCode?: number }; message?: string } | undefined;
          const statusCode = boom?.output?.statusCode;
          const errMessage = boom?.message || 'WhatsApp connection closed.';

          if (entry.manualDisconnect) {
            entry.state = 'disconnected';
            finishInitial();
            return;
          }

          if (statusCode === DisconnectReason.loggedOut) {
            entry.state = 'logged_out';
            entry.qrCodeDataUrl = null;
            entry.pairingCode = null;
            entry.linkedPhone = undefined;
            entry.linkedName = undefined;
            entry.lastError = 'Device was logged out from WhatsApp. Scan QR or pair again.';
            cleanupSocketOnly(entry);
            fs.rmSync(sessionDir, { recursive: true, force: true });
            entry.onLoggedOut?.();
            finishInitial();
            return;
          }

          if (statusCode === DisconnectReason.connectionReplaced) {
            entry.state = 'disconnected';
            entry.lastError = 'WhatsApp session was opened elsewhere. Reconnect here to resume.';
            cleanupSocketOnly(entry);
            finishInitial();
            return;
          }

          const shouldAutoReconnect =
            statusCode === DisconnectReason.restartRequired ||
            hasSavedCreds(safeId);

          if (shouldAutoReconnect && entry.reconnectAttempts < 6) {
            entry.reconnectAttempts += 1;
            entry.state = 'connecting';
            const delayMs = statusCode === DisconnectReason.restartRequired ? 800 : Math.min(8000, 1500 * entry.reconnectAttempts);
            entry.reconnectTimer = setTimeout(() => {
              void startWhatsappSession(safeId, {
                onConnected: entry.onConnected,
                onLoggedOut: entry.onLoggedOut,
              }).catch(() => {});
            }, delayMs);
            if (!settled && statusCode !== DisconnectReason.restartRequired) {
              entry.lastError = errMessage;
              finishInitial();
            }
            return;
          }

          entry.state = 'error';
          entry.lastError = errMessage;
          finishInitial();
        }
      })();
    });

    return initialPromise;
  };

  entry.connectingPromise = runConnect().finally(() => {
    entry.connectingPromise = null;
  });
  return entry.connectingPromise;
}

export async function disconnectWhatsappSession(
  businessId: string,
  logout = false
): Promise<WhatsappSessionStatus> {
  const safeId = sanitizeBusinessId(businessId);
  if (!safeId) throw new Error('Invalid business ID.');
  const entry = getOrCreateEntry(safeId);
  entry.manualDisconnect = true;

  if (logout && entry.sock) {
    try {
      await entry.sock.logout();
    } catch {
      // ignore if socket already closed
    }
  }
  cleanupSocketOnly(entry);
  entry.qrCodeDataUrl = null;
  entry.pairingCode = null;
  entry.lastError = undefined;
  entry.reconnectAttempts = 0;

  if (logout) {
    entry.state = 'disconnected';
    entry.linkedPhone = undefined;
    entry.linkedName = undefined;
    try {
      fs.rmSync(getSessionDir(safeId), { recursive: true, force: true });
    } catch {
      // ignore fs cleanup error
    }
  } else {
    entry.state = 'disconnected';
  }
  return getWhatsappSessionStatus(safeId);
}

export async function checkNumbersOnWhatsapp(
  businessId: string,
  rawPhones: string[]
): Promise<Map<string, { exists: boolean; jid: string }> | null> {
  const safeId = sanitizeBusinessId(businessId);
  const entry = sessions.get(safeId);
  if (!entry || entry.state !== 'connected' || !entry.sock) {
    return null;
  }

  const digitsList = Array.from(
    new Set(rawPhones.map(normalizeWhatsappDigits).filter((d) => d.length >= 9))
  );
  const map = new Map<string, { exists: boolean; jid: string }>();
  if (digitsList.length === 0) return map;

  try {
    const CHUNK = 50;
    for (let i = 0; i < digitsList.length; i += CHUNK) {
      const slice = digitsList.slice(i, i + CHUNK);
      const results = await entry.sock.onWhatsApp(...slice);
      if (Array.isArray(results)) {
        for (const r of results) {
          const phoneKey = extractJidPhone(r.jid);
          if (phoneKey) {
            map.set(phoneKey, { exists: Boolean(r.exists), jid: r.jid });
          }
        }
      }
    }
    return map;
  } catch {
    return null;
  }
}

export async function sendTextViaLinkedWhatsapp(
  businessId: string,
  rawPhone: string,
  text: string,
  precheckedJid?: string
): Promise<{
  ok: boolean;
  provider: string;
  recipient: string;
  messageId?: string;
  detail: string;
}> {
  const safeId = sanitizeBusinessId(businessId);
  const digits = normalizeWhatsappDigits(rawPhone);
  const entry = sessions.get(safeId);

  if (!digits || digits.length < 9) {
    return {
      ok: false,
      provider: 'whatsapp-linked',
      recipient: digits,
      detail: 'Valid phone number is required.',
    };
  }
  if (!entry || entry.state !== 'connected' || !entry.sock) {
    return {
      ok: false,
      provider: 'whatsapp-linked',
      recipient: digits,
      detail: 'WhatsApp device is not connected. Scan QR or pair with phone code first.',
    };
  }

  let targetJid = precheckedJid || '';
  if (!targetJid) {
    try {
      const checked = await entry.sock.onWhatsApp(digits);
      if (Array.isArray(checked) && checked.length > 0) {
        const hit = checked[0];
        if (!hit.exists) {
          return {
            ok: false,
            provider: 'whatsapp-linked',
            recipient: digits,
            detail: 'Number is not registered on WhatsApp (use SMS fallback).',
          };
        }
        targetJid = hit.jid;
      } else if (Array.isArray(checked) && checked.length === 0) {
        return {
          ok: false,
          provider: 'whatsapp-linked',
          recipient: digits,
          detail: 'Number is not registered on WhatsApp (use SMS fallback).',
        };
      }
    } catch {
      targetJid = `${digits}@s.whatsapp.net`;
    }
  }

  if (!targetJid) {
    targetJid = `${digits}@s.whatsapp.net`;
  }

  try {
    const cleanText = String(text || '').trim().slice(0, 4096);
    const sent = await entry.sock.sendMessage(targetJid, { text: cleanText });
    return {
      ok: true,
      provider: 'whatsapp-linked',
      recipient: digits,
      ...(sent?.key?.id ? { messageId: sent.key.id } : {}),
      detail: `Sent via Linked WhatsApp (${entry.linkedPhone || 'Connected Device'})`,
    };
  } catch (err) {
    return {
      ok: false,
      provider: 'whatsapp-linked',
      recipient: digits,
      detail: `WhatsApp send failed: ${(err as Error).message || 'Connection interrupted.'}`,
    };
  }
}

export async function restoreSavedWhatsappSessions(
  businessIds: string[],
  callbacks?: {
    onConnected?: (businessId: string, info: { phone: string; name?: string }) => void;
    onLoggedOut?: (businessId: string) => void;
  }
): Promise<void> {
  for (const id of businessIds) {
    const safeId = sanitizeBusinessId(id);
    if (!safeId || !hasSavedCreds(safeId)) continue;
    try {
      await startWhatsappSession(safeId, {
        onConnected: callbacks?.onConnected
          ? (info) => callbacks.onConnected?.(safeId, info)
          : undefined,
        onLoggedOut: callbacks?.onLoggedOut
          ? () => callbacks.onLoggedOut?.(safeId)
          : undefined,
      });
    } catch {
      // keep startup non-blocking
    }
  }
}
