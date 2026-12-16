/**
 * Server configuration, read from environment variables.
 *
 * Rules: secrets are read here and nowhere else; nothing in this file ever
 * prints a value (problems name the variable, never its content); a partly set
 * configuration is reported as a problem rather than guessed at.
 */

export type ProviderKind = 'anthropic' | 'openai-compatible';

export interface LiveProviderConfig {
  kind: ProviderKind;
  apiKey: string;
  model: string;
  /** No trailing slash. */
  baseUrl: string;
  timeoutMs: number;
  maxTokens: number;
}

export interface SupabaseConfig {
  url: string;
  anonKey: string;
  serviceRoleKey: string;
}

export interface ServerConfig {
  port: number;
  /** The one browser origin allowed to call the API cross-origin. null = same-origin only. */
  allowedOrigin: string | null;
  /** null when no provider is configured: chat then answers "not configured". */
  provider: LiveProviderConfig | null;
  /** null when Supabase is not configured: the server cannot run and says why. */
  supabase: SupabaseConfig | null;
  /** Human-readable setup problems. Variable names only, never values. */
  problems: string[];
}

type Env = Record<string, string | undefined>;

const DEFAULT_BASE: Record<ProviderKind, string> = {
  anthropic: 'https://api.anthropic.com',
  'openai-compatible': 'https://api.openai.com/v1',
};

const clean = (v: string | undefined): string => (v ?? '').trim();

function intIn(env: Env, name: string, fallback: number, min: number, max: number, problems: string[]): number {
  const raw = clean(env[name]);
  if (!raw) return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min || n > max) {
    problems.push(`${name} must be a whole number from ${min} to ${max}. The default (${fallback}) is used.`);
    return fallback;
  }
  return n;
}

/** https everywhere; plain http only for a model server on this same machine. */
export function isAcceptableBaseUrl(value: string): boolean {
  try {
    const u = new URL(value);
    if (u.username || u.password) return false;
    if (u.protocol === 'https:') return true;
    return u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
  } catch {
    return false;
  }
}

export function loadConfig(env: Env): ServerConfig {
  const problems: string[] = [];

  // --- model provider -------------------------------------------------------
  let provider: LiveProviderConfig | null = null;
  const kindRaw = clean(env.AI_PROVIDER).toLowerCase();
  if (kindRaw) {
    if (kindRaw !== 'anthropic' && kindRaw !== 'openai-compatible') {
      problems.push('AI_PROVIDER must be "anthropic" or "openai-compatible". No provider is configured.');
    } else {
      const missing = ['AI_API_KEY', 'AI_MODEL'].filter((n) => !clean(env[n]));
      const base = (clean(env.AI_BASE_URL) || DEFAULT_BASE[kindRaw]).replace(/\/+$/, '');
      if (missing.length) {
        problems.push(`AI_PROVIDER is set but ${missing.join(' and ')} ${missing.length > 1 ? 'are' : 'is'} missing. No provider is configured.`);
      } else if (!isAcceptableBaseUrl(base)) {
        problems.push('AI_BASE_URL must be an https URL (http is allowed only for localhost) with no credentials in it. No provider is configured.');
      } else {
        provider = {
          kind: kindRaw,
          apiKey: clean(env.AI_API_KEY),
          model: clean(env.AI_MODEL),
          baseUrl: base,
          timeoutMs: intIn(env, 'AI_TIMEOUT_MS', 60_000, 1_000, 120_000, problems),
          maxTokens: intIn(env, 'AI_MAX_TOKENS', 1_024, 16, 8_192, problems),
        };
      }
    }
  } else if (clean(env.AI_API_KEY) || clean(env.AI_MODEL)) {
    problems.push('AI_API_KEY or AI_MODEL is set but AI_PROVIDER is not. No provider is configured.');
  }

  // --- Supabase ---------------------------------------------------------------
  let supabase: SupabaseConfig | null = null;
  const names = ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY'] as const;
  const missingDb = names.filter((n) => !clean(env[n]));
  if (missingDb.length) {
    problems.push(`Missing Supabase settings: ${missingDb.join(', ')}.`);
  } else {
    const url = clean(env.SUPABASE_URL).replace(/\/+$/, '');
    if (!isAcceptableBaseUrl(url)) {
      problems.push('SUPABASE_URL must be an https URL (http is allowed only for localhost) with no credentials in it.');
    } else {
      supabase = { url, anonKey: clean(env.SUPABASE_ANON_KEY), serviceRoleKey: clean(env.SUPABASE_SERVICE_ROLE_KEY) };
    }
  }

  // --- the rest -----------------------------------------------------------------
  const port = intIn(env, 'PORT', 8787, 1, 65_535, problems);
  let allowedOrigin: string | null = null;
  const originRaw = clean(env.ALLOWED_ORIGIN);
  if (originRaw) {
    try {
      const u = new URL(originRaw);
      if ((u.protocol === 'https:' || u.protocol === 'http:') && u.origin !== 'null') allowedOrigin = u.origin;
      else problems.push('ALLOWED_ORIGIN must be an origin such as https://app.example.com. Cross-origin calls stay blocked.');
    } catch {
      problems.push('ALLOWED_ORIGIN must be an origin such as https://app.example.com. Cross-origin calls stay blocked.');
    }
  }

  return { port, allowedOrigin, provider, supabase, problems };
}
