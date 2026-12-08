import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export type SupabaseKeyFormat =
  | 'missing'
  | 'sb_secret'
  | 'jwt_service_role'
  | 'sb_publishable'
  | 'jwt_anon'
  | 'other';

export type SupabaseKeySource =
  | 'SUPABASE_SECRET_KEY'
  | 'SUPABASE_SERVICE_ROLE_KEY'
  | 'none';

export interface SupabaseServerConfig {
  url: string;
  secretKey: string;
  keySource: SupabaseKeySource;
  publishableKeyConfigured: boolean;
  validUrl: boolean;
  usingPublicKeyInSecretSlot: boolean;
  keyFormat: SupabaseKeyFormat;
  hasDatabaseUrl: boolean;
  hostLabel: string;
}

function cleanEnvValue(raw: string | undefined): string {
  let val = String(raw || '').trim();
  if (
    (val.startsWith('"') && val.endsWith('"')) ||
    (val.startsWith("'") && val.endsWith("'"))
  ) {
    val = val.slice(1, -1).trim();
  }
  return val;
}

export function getSupabaseServerConfig(): SupabaseServerConfig {
  const url = cleanEnvValue(process.env.SUPABASE_URL).replace(/\/+$/, '');
  const primarySecret = cleanEnvValue(process.env.SUPABASE_SECRET_KEY);
  const legacySecret = cleanEnvValue(process.env.SUPABASE_SERVICE_ROLE_KEY);
  const secretKey = primarySecret || legacySecret;
  const keySource: SupabaseKeySource = primarySecret
    ? 'SUPABASE_SECRET_KEY'
    : legacySecret
    ? 'SUPABASE_SERVICE_ROLE_KEY'
    : 'none';

  const publishableKeyConfigured = Boolean(
    cleanEnvValue(process.env.SUPABASE_PUBLISHABLE_KEY) ||
      cleanEnvValue(process.env.SUPABASE_ANON_KEY) ||
      cleanEnvValue(process.env.VITE_SUPABASE_PUBLISHABLE_KEY)
  );
  const hasDatabaseUrl = Boolean(cleanEnvValue(process.env.DATABASE_URL));

  let validUrl = false;
  let hostLabel = '';
  if (url) {
    try {
      const parsed = new URL(url);
      const isHttps = parsed.protocol === 'https:';
      const isLocalDev =
        parsed.protocol === 'http:' &&
        (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
      validUrl = isHttps || isLocalDev;
      hostLabel = parsed.hostname;
    } catch {
      validUrl = false;
    }
  }

  let usingPublicKeyInSecretSlot = false;
  let keyFormat: SupabaseKeyFormat = secretKey ? 'other' : 'missing';

  if (secretKey.startsWith('sb_publishable_')) {
    usingPublicKeyInSecretSlot = true;
    keyFormat = 'sb_publishable';
  } else if (secretKey.startsWith('sb_secret_')) {
    // New opaque Supabase secret key format — never treat or decode as a JWT
    keyFormat = 'sb_secret';
  } else if (secretKey && secretKey.split('.').length === 3) {
    // Legacy JWT key format — inspect role claim purely to block accidental anon key
    try {
      const payload = JSON.parse(
        Buffer.from(secretKey.split('.')[1], 'base64url').toString('utf8')
      ) as { role?: string };
      if (payload?.role === 'anon') {
        usingPublicKeyInSecretSlot = true;
        keyFormat = 'jwt_anon';
      } else if (payload?.role === 'service_role') {
        keyFormat = 'jwt_service_role';
      }
    } catch {
      keyFormat = 'other';
    }
  }

  return {
    url,
    secretKey,
    keySource,
    publishableKeyConfigured,
    validUrl,
    usingPublicKeyInSecretSlot,
    keyFormat,
    hasDatabaseUrl,
    hostLabel,
  };
}

let cachedClient: SupabaseClient | null = null;
let cachedClientFingerprint = '';

/**
 * Returns a server-side administrative Supabase client backed by the official
 * @supabase/supabase-js SDK. Supports both `sb_secret_...` opaque keys and
 * legacy `service_role` JWT keys. Never import this file in browser code.
 */
export function getSupabaseAdminClient(): SupabaseClient | null {
  const cfg = getSupabaseServerConfig();
  if (!cfg.url || !cfg.validUrl || !cfg.secretKey || cfg.usingPublicKeyInSecretSlot) {
    return null;
  }

  const fingerprint = `${cfg.url}|${cfg.keySource}|${cfg.secretKey.length}|${cfg.secretKey.slice(0, 12)}`;
  if (cachedClient && cachedClientFingerprint === fingerprint) {
    return cachedClient;
  }

  const customFetch: typeof fetch | undefined =
    cfg.keyFormat === 'sb_secret'
      ? (input, init) => {
          const headers = new Headers(init?.headers);
          headers.set('apikey', cfg.secretKey);
          const authHeader = headers.get('Authorization');
          if (authHeader === `Bearer ${cfg.secretKey}`) {
            headers.delete('Authorization');
          }
          return fetch(input, { ...init, headers });
        }
      : undefined;

  cachedClient = createClient(cfg.url, cfg.secretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    db: {
      schema: 'public',
    },
    ...(customFetch ? { global: { fetch: customFetch } } : {}),
  });
  cachedClientFingerprint = fingerprint;
  return cachedClient;
}
