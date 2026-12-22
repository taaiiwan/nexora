/**
 * The server's two conversations with Supabase:
 *  - verifying who a browser's session token belongs to (never trusting the
 *    token's own contents), and
 *  - calling the server-only SQL functions with the service-role key.
 *
 * The service-role key is sent only to SUPABASE_URL, only from here.
 */
import type { SupabaseConfig } from './config.ts';
import { DB_CALL_TIMEOUT_MS } from './budget.ts';

export { DB_CALL_TIMEOUT_MS };

type Fetch = typeof fetch;

export type ServerErrorCode = 'unauthenticated' | 'forbidden' | 'not_found' | 'invalid' | 'conflict' | 'limit' | 'rate_limited' | 'unavailable' | 'provider' | 'unexpected';

/** An error that is safe to show a browser: the message is ours, never a database or provider message. */
export class ServerError extends Error {
  readonly status: number;
  readonly code: ServerErrorCode;
  readonly retryAfterSeconds?: number;
  readonly providerCode?: string;
  /** When a person's message was stored before this failed. */
  readonly userMessageId?: string;
  constructor(status: number, code: ServerErrorCode, message: string, extra: { retryAfterSeconds?: number; providerCode?: string; userMessageId?: string } = {}) {
    super(message);
    this.name = 'ServerError';
    this.status = status;
    this.code = code;
    this.retryAfterSeconds = extra.retryAfterSeconds;
    this.providerCode = extra.providerCode;
    this.userMessageId = extra.userMessageId;
  }
}

/** Per-call options. `timeoutMs` can only shorten the call's own limit (DB_CALL_TIMEOUT_MS), never lengthen it. */
export interface CallOptions {
  timeoutMs?: number;
}

export interface Database {
  /** The id of the person a session token belongs to, or a ServerError(401). */
  verifyUser(accessToken: string, opts?: CallOptions): Promise<string>;
  rpc<T>(name: string, args: Record<string, unknown>, opts?: CallOptions): Promise<T>;
  /**
   * Deletes the sign-in record of a person (Supabase Auth admin API, service-role key). The database
   * cascades from there: profile, Nexorans, conversations, messages, saves, reports, usage.
   */
  deleteUser(userId: string, opts?: CallOptions): Promise<void>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v);

/** Maps the custom SQLSTATEs the migration raises (NX001 to NX007) to API errors. Anything else is hidden. */
export function mapDatabaseError(status: number, body: unknown): ServerError {
  const b = (body && typeof body === 'object' ? body : {}) as { code?: unknown; message?: unknown; hint?: unknown };
  const code = typeof b.code === 'string' ? b.code : '';
  const message = typeof b.message === 'string' && b.message ? b.message : 'Something went wrong.';
  switch (code) {
    case 'NX001':
      return new ServerError(409, 'limit', message);
    case 'NX002': {
      const secs = Number.parseInt(typeof b.hint === 'string' ? b.hint : '', 10);
      return new ServerError(429, 'rate_limited', message, { retryAfterSeconds: Number.isFinite(secs) && secs > 0 && secs <= 3600 ? secs : 30 });
    }
    case 'NX003':
      return new ServerError(409, 'unavailable', message);
    case 'NX004':
      return new ServerError(404, 'not_found', message);
    case 'NX005':
      return new ServerError(400, 'invalid', message);
    case 'NX006':
      return new ServerError(403, 'forbidden', message);
    case 'NX007':
      return new ServerError(401, 'unauthenticated', message);
    default:
      return new ServerError(status >= 500 ? 503 : 500, 'unexpected', 'Something went wrong on our side. Try again.');
  }
}

export function createDatabase(cfg: SupabaseConfig, fetchImpl: Fetch = fetch): Database {
  const timeout = (o?: CallOptions) => AbortSignal.timeout(Math.max(1, Math.min(DB_CALL_TIMEOUT_MS, o?.timeoutMs ?? DB_CALL_TIMEOUT_MS)));
  const down = () => new ServerError(503, 'unexpected', 'Nexora’s database can’t be reached right now. Try again in a moment.');

  return {
    async verifyUser(accessToken, opts) {
      let res: Response;
      try {
        res = await fetchImpl(`${cfg.url}/auth/v1/user`, {
          headers: { apikey: cfg.anonKey, authorization: `Bearer ${accessToken}` },
          signal: timeout(opts),
          redirect: 'error',
        });
      } catch {
        throw down();
      }
      if (res.status === 401 || res.status === 403) throw new ServerError(401, 'unauthenticated', 'Please sign in again to continue.');
      if (!res.ok) throw down();
      const user = (await res.json().catch(() => null)) as { id?: unknown } | null;
      if (!user || !isUuid(user.id)) throw new ServerError(401, 'unauthenticated', 'Please sign in again to continue.');
      return user.id;
    },

    async deleteUser(userId, opts) {
      if (!isUuid(userId)) throw new ServerError(400, 'invalid', 'That account isn’t valid.');
      let res: Response;
      try {
        res = await fetchImpl(`${cfg.url}/auth/v1/admin/users/${userId}`, {
          method: 'DELETE',
          headers: { apikey: cfg.serviceRoleKey, authorization: `Bearer ${cfg.serviceRoleKey}` },
          signal: timeout(opts),
          redirect: 'error',
        });
      } catch {
        throw down();
      }
      // 404: already gone, which is the outcome the person asked for.
      if (res.status === 404) return;
      if (!res.ok) throw new ServerError(503, 'unexpected', 'We couldn’t delete the account just now. Nothing was lost. Try again in a moment.');
    },

    async rpc<T>(name: string, args: Record<string, unknown>, opts?: CallOptions): Promise<T> {
      let res: Response;
      try {
        res = await fetchImpl(`${cfg.url}/rest/v1/rpc/${name}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', accept: 'application/json', apikey: cfg.serviceRoleKey, authorization: `Bearer ${cfg.serviceRoleKey}` },
          body: JSON.stringify(args),
          signal: timeout(opts),
          redirect: 'error',
        });
      } catch {
        throw down();
      }
      const text = await res.text().catch(() => '');
      let json: unknown = null;
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
        json = null;
      }
      if (!res.ok) throw mapDatabaseError(res.status, json);
      return json as T;
    },
  };
}
