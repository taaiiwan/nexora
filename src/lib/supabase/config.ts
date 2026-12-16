/**
 * Where the real (Supabase) backend lives. Both values are PUBLIC by design:
 * the project URL and the publishable key ("sb_publishable_...") are meant to
 * ship in the browser; what they can reach is decided by row level security
 * in the database (supabase/migrations). A service-role key, a secret key or a
 * legacy JWT key must never be given here, and this module refuses them.
 *
 * The values are fixed at build time from NEXORA_SUPABASE_URL and
 * NEXORA_SUPABASE_PUBLISHABLE_KEY (scripts/build-lib.cjs). Without both, the
 * site is built with the browser-only demo backend (used by the test suite).
 */

export interface SupabaseConfig {
  /** e.g. https://abcdefgh.supabase.co (no trailing slash). */
  url: string;
  /** sb_publishable_... */
  publishableKey: string;
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

/** Validates and normalises. Throws ConfigError with a message that names the problem, never the value. */
export function parseSupabaseConfig(url: string, publishableKey: string): SupabaseConfig {
  let u: URL;
  try {
    u = new URL(url.trim());
  } catch {
    throw new ConfigError('The Supabase URL is not a valid URL.');
  }
  const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
  if (u.protocol !== 'https:' && !(local && u.protocol === 'http:')) throw new ConfigError('The Supabase URL must use https.');
  if (u.username || u.password || u.search || u.hash || (u.pathname !== '/' && u.pathname !== '')) {
    throw new ConfigError('The Supabase URL must be just the project address, like https://xxxx.supabase.co.');
  }
  const key = publishableKey.trim();
  if (!/^sb_publishable_[A-Za-z0-9_-]{10,}$/.test(key)) {
    throw new ConfigError('The Supabase key must be a publishable key (sb_publishable_...). Never put a secret or service-role key in the browser build.');
  }
  return { url: u.origin, publishableKey: key };
}

declare const process: { env: Record<string, string | undefined> };

/** The build-time configuration, or null when the site is built for demo mode. Throws ConfigError if it is set but wrong. */
export function buildSupabaseConfig(): SupabaseConfig | null {
  // esbuild replaces these two expressions with string literals, always (scripts/build-lib.cjs).
  const url = process.env.NEXORA_SUPABASE_URL ?? '';
  const key = process.env.NEXORA_SUPABASE_PUBLISHABLE_KEY ?? '';
  if (!url && !key) return null;
  return parseSupabaseConfig(url, key);
}
