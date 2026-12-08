import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const env =
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env || {};

const supabaseUrl = String(env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
const supabasePublishableKey = String(
  env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY || ''
).trim();

// Safety guard: never allow a backend secret key to initialize a browser client
const isSafeBrowserKey =
  Boolean(supabasePublishableKey) && !supabasePublishableKey.startsWith('sb_secret_');

let browserClient: SupabaseClient | null = null;

if (supabaseUrl && isSafeBrowserKey) {
  try {
    const parsed = new URL(supabaseUrl);
    if (parsed.protocol === 'https:' || parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
      browserClient = createClient(supabaseUrl, supabasePublishableKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
        db: {
          schema: 'public',
        },
      });
    }
  } catch {
    browserClient = null;
  }
}

/**
 * Optional browser-side Supabase client initialized strictly with
 * VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY (respects RLS).
 * Secret keys are never used or exposed in browser code.
 */
export function getSupabaseBrowserClient(): SupabaseClient | null {
  return browserClient;
}

export function isSupabaseBrowserConfigured(): boolean {
  return Boolean(browserClient);
}
