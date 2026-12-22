/**
 * The real implementation of the Backend contract, on Supabase.
 *
 *  - Accounts: Supabase Auth (GoTrue REST). The session (access and refresh
 *    token) is kept in localStorage under STORAGE_KEYS.auth, refreshed before it
 *    expires, and shared between tabs.
 *  - Data: PostgREST with the signed-in person's token. What a person can read
 *    or write is decided by row level security in the database, never here:
 *    the checks in this file only give friendlier errors earlier.
 *  - Community: the `public_listings` view (the only thing a signed-out visitor
 *    can read) and the database functions publish_assistant, save_listing, ...
 *  - Chat: the browser cannot write messages. sendMessage and retryReply call
 *    this site's own server (/api/chat/*, server/), which checks the token,
 *    reads the Nexoran's private instructions, calls the model and stores both
 *    messages. Model keys never reach the browser.
 *
 * Only fetch is used (no SDK), so it runs anywhere and is tested with a fake fetch.
 * The behaviour of every method mirrors the demo backend, which is the
 * executable specification (tests/backend.test.ts).
 */
import { BackendError, STORAGE_KEYS } from '../backend.ts';
import type {
  AssistantListItem,
  Backend,
  ChatTarget,
  KeyValueStorage,
  ListingQuery,
  PublishInput,
  SendOptions,
  SendResult,
  Session,
  SignUpInput,
} from '../backend.ts';
import { safeStorage } from '../storage.ts';
import { CATEGORIES } from '../types.ts';
import type { Assistant, AssistantConfig, Category, Conversation, Message, PublicListing, SavedListing, Usage, User } from '../types.ts';
import {
  emailError,
  normaliseEmail,
  passwordError,
  validateAssistantConfig,
  validateConversationTitle,
  validateDisplayName,
  validateMessage,
  validatePublish,
  validateReport,
  validateSignUp,
} from '../validation.ts';
import type { FieldErrors } from '../validation.ts';
import type { ProviderErrorCode } from '../provider.ts';
import { parseSupabaseConfig } from './config.ts';

export interface SupabaseBackendOptions {
  url: string;
  publishableKey: string;
  fetch?: typeof fetch;
  /** Where the session is kept. Default: localStorage (memory if it is blocked). */
  storage?: KeyValueStorage;
  now?: () => number;
  /** Base path of this site's chat server. Default `/api`. */
  apiBase?: string;
  /** Milliseconds before an ordinary request gives up. Default 20 000. */
  timeoutMs?: number;
  /** Milliseconds before a chat request gives up. Default 90 000. */
  chatTimeoutMs?: number;
}

const SIGNIN_FAILED = 'Email or password is incorrect.';
const NETWORK = 'We can’t reach Nexora right now. Check your connection and try again.';
const GENERIC = 'Something went wrong on our side. Please try again.';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v);
/** Refresh this long before the access token ends. */
const REFRESH_MARGIN_S = 60;

const notFound = (what = 'that Nexoran'): BackendError => new BackendError('not_found', `We couldn’t find ${what}. It may have been deleted.`);
const noLongerShared = (): BackendError => new BackendError('not_found', 'We couldn’t find that Nexoran. It may no longer be shared.');
const invalid = (fields: FieldErrors, message = 'Check the highlighted fields and try again.'): BackendError => new BackendError('invalid', message, { fields });

interface StoredAuth {
  accessToken: string;
  refreshToken: string;
  /** Epoch seconds. */
  expiresAt: number;
  user: User;
}

type Json = Record<string, unknown>;
interface Reply {
  status: number;
  body: unknown;
  headers: Headers;
}

// ---- row shapes (what PostgREST returns) --------------------------------------
interface AssistantRow {
  id: string;
  owner_id: string;
  name: string;
  description: string;
  role: string;
  purpose: string;
  audience: string;
  knowledge: string;
  expertise: string[];
  personality: Assistant['personality'];
  reply_length: Assistant['replyLength'];
  reply_format: Assistant['replyFormat'];
  style_notes: string;
  capabilities: Assistant['capabilities'];
  dos: string;
  donts: string;
  instructions: string;
  model_name: string | null;
  visibility: Assistant['visibility'];
  category: Category | null;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}
interface ConversationRow {
  id: string;
  assistant_id: string;
  owner_id: string;
  title: string;
  created_at: string;
  updated_at: string;
}
interface MessageRow {
  id: string;
  conversation_id: string;
  role: Message['role'];
  content: string;
  demo: boolean;
  created_at: string;
}
interface ListingRow {
  id: string;
  name: string;
  description: string;
  role: string;
  purpose: string;
  category: Category;
  expertise: string[];
  personality: PublicListing['personality'];
  capabilities: PublicListing['capabilities'];
  creator_name: string | null;
  sample: boolean;
  published_at: string;
  save_count: number | string;
}

const toAssistant = (r: AssistantRow): Assistant => ({
  id: r.id,
  ownerId: r.owner_id,
  name: r.name,
  description: r.description,
  role: r.role,
  purpose: r.purpose,
  audience: r.audience,
  knowledge: r.knowledge,
  expertise: [...r.expertise],
  personality: [...r.personality],
  replyLength: r.reply_length,
  replyFormat: r.reply_format,
  styleNotes: r.style_notes,
  capabilities: [...r.capabilities],
  dos: r.dos,
  donts: r.donts,
  instructions: r.instructions,
  model: { provider: 'default', model: r.model_name },
  visibility: r.visibility,
  category: r.category,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  publishedAt: r.published_at,
});

const configToRow = (c: AssistantConfig): Json => ({
  name: c.name,
  description: c.description,
  role: c.role,
  purpose: c.purpose,
  audience: c.audience,
  knowledge: c.knowledge,
  expertise: c.expertise,
  personality: c.personality,
  reply_length: c.replyLength,
  reply_format: c.replyFormat,
  style_notes: c.styleNotes,
  capabilities: c.capabilities,
  dos: c.dos,
  donts: c.donts,
  instructions: c.instructions,
  model_provider: 'default',
  model_name: c.model.model,
});

const toConversation = (r: ConversationRow): Conversation => ({
  id: r.id,
  assistantId: r.assistant_id,
  ownerId: r.owner_id,
  title: r.title,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const toMessage = (r: MessageRow): Message => ({ id: r.id, conversationId: r.conversation_id, role: r.role, content: r.content, demo: r.demo, createdAt: r.created_at });

const toListing = (r: ListingRow): PublicListing => ({
  id: r.id,
  name: r.name,
  description: r.description,
  role: r.role,
  purpose: r.purpose,
  category: r.category,
  expertise: [...r.expertise],
  personality: [...r.personality],
  capabilities: [...r.capabilities],
  creatorName: r.creator_name ?? 'Nexora member',
  sample: !!r.sample,
  publishedAt: r.published_at,
  saveCount: Number(r.save_count) || 0,
});

/**
 * How long the browser waits for a chat reply. It must stay longer than the server's request budget
 * (REQUEST_BUDGET_MS in server/budget.ts, 180 s): the server then always answers first, with a clear
 * message, and the browser's own timeout is only a last resort. A test keeps the two in step.
 */
export const DEFAULT_CHAT_TIMEOUT_MS = 190_000;

const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);

export function createSupabaseBackend(options: SupabaseBackendOptions): Backend {
  const cfg = parseSupabaseConfig(options.url, options.publishableKey);
  const doFetch: typeof fetch = options.fetch ?? ((...a) => globalThis.fetch(...a));
  const store = options.storage ?? safeStorage('local');
  const now = options.now ?? (() => Date.now());
  const apiBase = (options.apiBase ?? '/api').replace(/\/+$/, '');
  const timeoutMs = options.timeoutMs ?? 20_000;
  const chatTimeoutMs = options.chatTimeoutMs ?? DEFAULT_CHAT_TIMEOUT_MS;
  const nowS = (): number => Math.floor(now() / 1000);
  const iso = (epochS: number): string => new Date(epochS * 1000).toISOString();

  // ---- low level http -------------------------------------------------------------
  async function send(
    url: string,
    init: { method?: string; headers?: Record<string, string>; body?: unknown; signal?: AbortSignal; timeout?: number },
  ): Promise<Reply> {
    const ctl = new AbortController();
    let timedOut = false;
    const t = setTimeout(() => {
      timedOut = true;
      ctl.abort();
    }, init.timeout ?? timeoutMs);
    const onAbort = (): void => ctl.abort();
    if (init.signal) {
      if (init.signal.aborted) ctl.abort();
      else init.signal.addEventListener('abort', onAbort, { once: true });
    }
    try {
      const res = await doFetch(url, {
        method: init.method ?? 'GET',
        headers: { ...(init.body !== undefined ? { 'content-type': 'application/json' } : {}), ...init.headers },
        body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
        signal: ctl.signal,
        redirect: 'error',
        credentials: 'omit',
      });
      const text = await res.text();
      let body: unknown = null;
      if (text) {
        try {
          body = JSON.parse(text);
        } catch {
          body = null;
        }
      }
      return { status: res.status, body, headers: res.headers };
    } catch (e) {
      if (init.signal?.aborted) throw Object.assign(new Error('aborted'), { aborted: true });
      if (timedOut) throw Object.assign(new Error('timeout'), { timedOut: true });
      void e;
      throw new BackendError('unexpected', NETWORK);
    } finally {
      clearTimeout(t);
      init.signal?.removeEventListener('abort', onAbort);
    }
  }

  /** A timeout or abort outside chat is just "can't reach Nexora". */
  const plainSend: typeof send = async (url, init) => {
    try {
      return await send(url, init);
    } catch (e) {
      if (e instanceof BackendError) throw e;
      throw new BackendError('unexpected', NETWORK);
    }
  };

  // ---- error mapping ----------------------------------------------------------------
  function fromRest(r: Reply): BackendError {
    const b = isObj(r.body) ? r.body : {};
    const code = str(b.code) ?? '';
    const message = str(b.message) ?? '';
    const hint = Number.parseInt(str(b.hint) ?? '', 10);
    switch (code) {
      case 'NX001':
        return new BackendError('limit', message || GENERIC);
      case 'NX002':
        return new BackendError('rate_limited', message || 'Please try again in a moment.', Number.isFinite(hint) && hint > 0 ? { retryAfterSeconds: hint } : {});
      case 'NX003':
        return new BackendError('unavailable', message || GENERIC);
      case 'NX004':
        return new BackendError('not_found', message || 'We couldn’t find that. It may have been deleted.');
      case 'NX005':
        return new BackendError('invalid', message || 'Check what you entered and try again.');
      case 'NX006':
        return new BackendError('forbidden', message || 'You can’t do that.');
      case 'NX007':
        return new BackendError('unauthenticated', message || 'Please sign in to continue.');
      case '42501': // row-level security refused it: for the person it is as if it does not exist
        return new BackendError('not_found', 'We couldn’t find that. It may have been deleted.');
      case '22P02': // not a valid uuid etc.
        return new BackendError('not_found', 'We couldn’t find that. It may have been deleted.');
      case '23505':
        return new BackendError('conflict', 'That already exists.');
      case '23514':
        return new BackendError('invalid', 'Check what you entered and try again.');
      default:
        break;
    }
    if (r.status === 401 || code === 'PGRST301' || code === 'PGRST303') return new BackendError('unauthenticated', 'Please sign in to continue.');
    if (r.status === 429) return new BackendError('rate_limited', 'You’re doing that a lot. Try again in a moment.', { retryAfterSeconds: 30 });
    if (r.status === 404) return new BackendError('not_found', 'We couldn’t find that. It may have been deleted.');
    return new BackendError('unexpected', GENERIC);
  }

  // ---- session ------------------------------------------------------------------------
  let auth: StoredAuth | null = null;
  let authLoaded = false;
  const listeners = new Set<(s: Session | null) => void>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let refreshing: Promise<StoredAuth> | null = null;

  const publicSession = (a: StoredAuth): Session => ({ user: { ...a.user }, expiresAt: iso(a.expiresAt) });

  function readStored(): StoredAuth | null {
    try {
      const raw = store.getItem(STORAGE_KEYS.auth);
      if (!raw) return null;
      const p = JSON.parse(raw) as Partial<StoredAuth>;
      if (!p || typeof p.accessToken !== 'string' || typeof p.refreshToken !== 'string' || typeof p.expiresAt !== 'number' || !isObj(p.user)) return null;
      const u = p.user as Partial<User>;
      if (typeof u.id !== 'string' || typeof u.email !== 'string' || typeof u.displayName !== 'string') return null;
      return { accessToken: p.accessToken, refreshToken: p.refreshToken, expiresAt: p.expiresAt, user: { id: u.id, email: u.email, displayName: u.displayName, createdAt: typeof u.createdAt === 'string' ? u.createdAt : iso(0) } };
    } catch {
      return null;
    }
  }

  function writeStored(a: StoredAuth | null): void {
    try {
      if (a) store.setItem(STORAGE_KEYS.auth, JSON.stringify(a));
      else store.removeItem(STORAGE_KEYS.auth);
    } catch {
      /* storage failed: the session lives in memory for this visit */
    }
  }

  function emit(): void {
    const s = auth ? publicSession(auth) : null;
    for (const l of [...listeners]) {
      try {
        l(s);
      } catch {
        /* one listener must not break the others */
      }
    }
  }

  function scheduleRefresh(): void {
    if (timer) clearTimeout(timer);
    timer = undefined;
    if (!auth) return;
    const ms = Math.min(Math.max((auth.expiresAt - REFRESH_MARGIN_S - nowS()) * 1000, 1000), 2 ** 31 - 1);
    timer = setTimeout(() => {
      void ensureFresh(true).catch(() => undefined);
    }, ms);
    (timer as { unref?: () => void }).unref?.();
  }

  function setAuth(a: StoredAuth | null, announce: boolean): void {
    auth = a;
    authLoaded = true;
    writeStored(a);
    scheduleRefresh();
    if (announce) emit();
  }

  function load(): StoredAuth | null {
    if (!authLoaded) {
      auth = readStored();
      authLoaded = true;
      scheduleRefresh();
    }
    return auth;
  }

  // Another tab signed in, out or refreshed.
  const target = globalThis as unknown as { addEventListener?: (t: string, l: (e: { key: string | null }) => void) => void };
  target.addEventListener?.('storage', (e) => {
    if (e.key === STORAGE_KEYS.auth || e.key === null) {
      const before = auth?.user.id ?? null;
      const incoming = readStored();
      auth = incoming;
      authLoaded = true;
      scheduleRefresh();
      if ((incoming?.user.id ?? null) !== before || !incoming) emit();
    }
  });

  const authHeaders = (token?: string): Record<string, string> => ({ apikey: cfg.publishableKey, ...(token ? { authorization: `Bearer ${token}` } : {}) });

  function fromAuthError(r: Reply, ctx: 'signup' | 'signin' | 'other'): BackendError {
    const b = isObj(r.body) ? r.body : {};
    const code = str(b.error_code) ?? str(b.code) ?? '';
    if (r.status === 429 || code === 'over_request_rate_limit' || code === 'over_email_send_rate_limit') {
      return new BackendError('rate_limited', 'Too many attempts. Wait a few minutes and try again.', { retryAfterSeconds: 60 });
    }
    switch (code) {
      case 'invalid_credentials':
        return new BackendError('unauthenticated', SIGNIN_FAILED);
      case 'email_not_confirmed':
        return new BackendError('unauthenticated', 'Confirm your email first: open the link we sent you, then sign in.');
      case 'user_already_exists':
      case 'email_exists':
        return new BackendError('conflict', 'An account with this email already exists. Try signing in instead.', { fields: { email: 'An account with this email already exists.' } });
      case 'weak_password':
        return invalid({ password: 'That password is too easy to guess. Try a longer or less common one.' });
      case 'email_address_invalid':
      case 'validation_failed':
        return invalid({ email: 'Enter a valid email address, like name@example.com.' });
      case 'signup_disabled':
      case 'email_provider_disabled':
        return new BackendError('unavailable', 'New accounts can’t be created right now.');
      case 'user_banned':
        return new BackendError('forbidden', 'This account can’t sign in.');
      default:
        break;
    }
    if (ctx === 'signin' && (r.status === 400 || r.status === 401 || r.status === 422)) return new BackendError('unauthenticated', SIGNIN_FAILED);
    return new BackendError('unexpected', GENERIC);
  }

  /** The profile row is the home of the display name. Falls back to what the sign-in returned. */
  async function readProfile(token: string, userId: string): Promise<{ displayName: string; createdAt: string | null } | null> {
    try {
      const r = await plainSend(`${cfg.url}/rest/v1/profiles?select=display_name,created_at&id=eq.${userId}`, { headers: authHeaders(token) });
      if (r.status !== 200 || !Array.isArray(r.body) || !isObj(r.body[0])) return null;
      const dn = str(r.body[0].display_name);
      return dn ? { displayName: dn, createdAt: str(r.body[0].created_at) ?? null } : null;
    } catch {
      return null;
    }
  }

  async function sessionFromTokenResponse(b: Json, fallbackName: string): Promise<StoredAuth> {
    const access = str(b.access_token);
    const refresh = str(b.refresh_token);
    const u = isObj(b.user) ? b.user : null;
    const id = u ? str(u.id) : undefined;
    const email = u ? str(u.email) : undefined;
    if (!access || !refresh || !u || !id || !email) throw new BackendError('unexpected', GENERIC);
    const expiresAt = typeof b.expires_at === 'number' ? b.expires_at : nowS() + (typeof b.expires_in === 'number' ? b.expires_in : 3600);
    const meta = isObj(u.user_metadata) ? u.user_metadata : {};
    const profile = await readProfile(access, id);
    return {
      accessToken: access,
      refreshToken: refresh,
      expiresAt,
      user: { id, email, displayName: profile?.displayName ?? str(meta.display_name) ?? fallbackName, createdAt: str(u.created_at) ?? profile?.createdAt ?? iso(nowS()) },
    };
  }

  /** Makes sure the access token is valid for at least the margin. Concurrent calls share one refresh. */
  async function ensureFresh(force = false): Promise<StoredAuth> {
    const cur = load();
    if (!cur) throw new BackendError('unauthenticated', 'Please sign in to continue.');
    if (!force && cur.expiresAt - nowS() > REFRESH_MARGIN_S) return cur;
    if (refreshing) return refreshing;
    const startedWith = cur.refreshToken;
    refreshing = (async () => {
      try {
        // Another tab may already have refreshed: use its result instead of burning the refresh token twice.
        const stored = readStored();
        if (stored && stored.refreshToken !== startedWith && stored.expiresAt - nowS() > REFRESH_MARGIN_S) {
          setAuth(stored, false);
          return stored;
        }
        const r = await plainSend(`${cfg.url}/auth/v1/token?grant_type=refresh_token`, { method: 'POST', headers: authHeaders(), body: { refresh_token: startedWith } });
        if (r.status === 200 && isObj(r.body) && str(r.body.access_token) && str(r.body.refresh_token)) {
          const b = r.body;
          const next: StoredAuth = {
            accessToken: str(b.access_token) as string,
            refreshToken: str(b.refresh_token) as string,
            expiresAt: typeof b.expires_at === 'number' ? b.expires_at : nowS() + (typeof b.expires_in === 'number' ? b.expires_in : 3600),
            user: cur.user,
          };
          setAuth(next, false);
          return next;
        }
        if (r.status === 400 || r.status === 401 || r.status === 403 || r.status === 422) {
          // The refresh token was revoked, used or has expired: the session is over.
          setAuth(null, true);
          throw new BackendError('unauthenticated', 'Please sign in to continue.');
        }
        throw new BackendError('unexpected', r.status === 429 ? 'Too many requests. Try again in a moment.' : NETWORK);
      } finally {
        refreshing = null;
      }
    })();
    return refreshing;
  }

  async function requireToken(): Promise<{ token: string; userId: string }> {
    const a = await ensureFresh();
    return { token: a.accessToken, userId: a.user.id };
  }

  // ---- PostgREST helpers ----------------------------------------------------------------
  interface RestInit {
    method?: string;
    body?: unknown;
    prefer?: string;
    /** Sends the person's token. False: anonymous (public reads). */
    signedIn?: boolean;
  }

  async function rest(path: string, init: RestInit = {}): Promise<unknown> {
    const run = async (token?: string): Promise<Reply> =>
      plainSend(`${cfg.url}/rest/v1/${path}`, { method: init.method, body: init.body, headers: { ...authHeaders(token), ...(init.prefer ? { prefer: init.prefer } : {}) } });
    let token: string | undefined;
    if (init.signedIn !== false && load()) token = (await requireToken()).token;
    let r = await run(token);
    if (r.status === 401 && token) {
      // The token was refused (clock skew, revoked): refresh once and retry.
      token = (await ensureFresh(true)).accessToken;
      r = await run(token);
    }
    if (r.status >= 200 && r.status < 300) return r.body;
    throw fromRest(r);
  }

  const needUser = async (): Promise<{ userId: string }> => {
    const { userId } = await requireToken();
    return { userId };
  };

  const rows = <T>(body: unknown): T[] => (Array.isArray(body) ? (body as T[]) : []);
  const rpc = (name: string, args: Json): Promise<unknown> => rest(`rpc/${name}`, { method: 'POST', body: args });

  async function ownAssistantRow(id: string): Promise<AssistantRow> {
    if (!isUuid(id)) throw notFound();
    const r = rows<AssistantRow>(await rest(`assistants?select=*&id=eq.${id}`))[0];
    if (!r) throw notFound();
    return r;
  }

  async function listingRows(ids: string[]): Promise<Map<string, PublicListing>> {
    const out = new Map<string, PublicListing>();
    const good = ids.filter(isUuid);
    if (!good.length) return out;
    for (const r of rows<ListingRow>(await rest(`public_listings?select=*&id=in.(${good.join(',')})`, { signedIn: false }))) out.set(r.id, toListing(r));
    return out;
  }

  async function resolveTarget(userId: string, assistantId: string): Promise<ChatTarget> {
    if (!isUuid(assistantId)) throw notFound();
    const own = rows<AssistantRow>(await rest(`assistants?select=*&id=eq.${assistantId}&owner_id=eq.${userId}`))[0];
    if (own) return { kind: 'own', assistant: toAssistant(own) };
    const saved = rows<{ saved_at: string }>(await rest(`saves?select=saved_at&assistant_id=eq.${assistantId}&user_id=eq.${userId}`))[0];
    if (!saved) throw notFound();
    const listing = (await listingRows([assistantId])).get(assistantId) ?? null;
    return { kind: 'saved', listing, assistantId, available: !!listing, savedAt: saved.saved_at };
  }

  // ---- chat server ------------------------------------------------------------------------
  function fromChatServer(r: Reply): BackendError {
    const e = isObj(r.body) && isObj(r.body.error) ? r.body.error : null;
    if (!e) {
      if (r.status === 504 || r.status === 408) return new BackendError('provider', 'The reply took too long. Try again.', { provider: 'timeout' });
      return new BackendError('provider', 'The chat service is unavailable right now. Try again in a moment.', { provider: 'unavailable' });
    }
    const code = str(e.code) ?? 'unexpected';
    const message = str(e.message) ?? GENERIC;
    const known = ['unauthenticated', 'forbidden', 'not_found', 'invalid', 'conflict', 'limit', 'rate_limited', 'unavailable', 'provider', 'unexpected'] as const;
    const c = (known as readonly string[]).includes(code) ? (code as (typeof known)[number]) : 'unexpected';
    const retry = typeof e.retryAfterSeconds === 'number' ? { retryAfterSeconds: e.retryAfterSeconds } : {};
    const provider = c === 'provider' ? { provider: (str(e.providerCode) ?? 'unavailable') as ProviderErrorCode } : {};
    return new BackendError(c, message, { ...retry, ...provider });
  }

  async function callChat(path: 'send' | 'retry', body: Json, opts: SendOptions | undefined): Promise<{ assistantMessageId: string; userMessageId: string | null }> {
    const { token } = await requireToken();
    let r: Reply;
    try {
      r = await send(`${apiBase}/chat/${path}`, { method: 'POST', body, headers: { authorization: `Bearer ${token}` }, signal: opts?.signal, timeout: chatTimeoutMs });
    } catch (e) {
      if (e instanceof BackendError) {
        throw new BackendError('provider', NETWORK, { provider: 'unavailable' });
      }
      if ((e as { aborted?: boolean }).aborted) throw new BackendError('provider', 'Cancelled.', { provider: 'aborted' });
      throw new BackendError('provider', 'The reply took too long. Try again.', { provider: 'timeout' });
    }
    if (r.status !== 200 || !isObj(r.body) || !str(r.body.assistantMessageId)) throw fromChatServer(r);
    const um = str(r.body.userMessageId);
    return { assistantMessageId: str(r.body.assistantMessageId) as string, userMessageId: um ?? null };
  }

  async function sendResult(conversationId: string, assistantMessageId: string, userMessageId: string | null): Promise<SendResult> {
    try {
      const ids = userMessageId ? [userMessageId, assistantMessageId] : [assistantMessageId];
      const msgs = rows<MessageRow>(await rest(`messages?select=*&id=in.(${ids.join(',')})`)).map(toMessage);
      const assistantMessage = msgs.find((m) => m.id === assistantMessageId);
      let userMessage = userMessageId ? msgs.find((m) => m.id === userMessageId) : undefined;
      if (!userMessage) {
        // Retry: the message being answered is the person's latest one before the reply.
        const latest = rows<MessageRow>(await rest(`messages?select=*&conversation_id=eq.${conversationId}&role=eq.user&order=created_at.desc&limit=1`)).map(toMessage)[0];
        userMessage = latest;
      }
      const conv = rows<ConversationRow>(await rest(`conversations?select=*&id=eq.${conversationId}`))[0];
      if (!assistantMessage || !userMessage || !conv) throw new Error('incomplete');
      return { conversation: toConversation(conv), userMessage, assistantMessage };
    } catch (e) {
      if (e instanceof BackendError && e.code === 'unauthenticated') throw e;
      throw new BackendError('unexpected', 'The reply was saved but couldn’t be loaded. Reload this conversation to see it.');
    }
  }

  // ---- the Backend ------------------------------------------------------------------------------
  const backend: Backend = {
    mode: 'supabase',

    async getSession() {
      const cur = load();
      if (!cur) return null;
      if (cur.expiresAt - nowS() <= REFRESH_MARGIN_S) {
        try {
          return publicSession(await ensureFresh());
        } catch (e) {
          // A bad session reads as signed out; a network problem keeps the stored one for now.
          if (e instanceof BackendError && e.code === 'unauthenticated') return null;
          return nowS() < cur.expiresAt ? publicSession(cur) : null;
        }
      }
      return publicSession(cur);
    },

    async signUp(input: SignUpInput) {
      const v = validateSignUp(input);
      if (!v.ok) throw invalid(v.errors);
      const r = await plainSend(`${cfg.url}/auth/v1/signup`, {
        method: 'POST',
        headers: authHeaders(),
        body: { email: v.value.email, password: v.value.password, data: { display_name: v.value.displayName } },
      });
      if (r.status < 200 || r.status >= 300 || !isObj(r.body)) throw fromAuthError(r, 'signup');
      if (str(r.body.access_token)) {
        const a = await sessionFromTokenResponse(r.body, v.value.displayName);
        setAuth(a, true);
        return publicSession(a);
      }
      // No session: email confirmation is on. For an address that is already registered Supabase answers with a
      // user that has no identities (so it does not reveal who is registered); treat that as a conflict.
      const user = isObj(r.body.user) ? r.body.user : r.body;
      if (Array.isArray(user.identities) && user.identities.length === 0) {
        throw new BackendError('conflict', 'An account with this email already exists. Try signing in instead.', { fields: { email: 'An account with this email already exists.' } });
      }
      throw new BackendError('confirm_email', `We’ve sent a confirmation link to ${v.value.email}. Open it, then come back and sign in.`);
    },

    async signIn(input) {
      const email = normaliseEmail(input?.email);
      const password = typeof input?.password === 'string' ? input.password : '';
      if (emailError(email) || passwordError(password) === 'Enter a password.') throw new BackendError('unauthenticated', SIGNIN_FAILED);
      const r = await plainSend(`${cfg.url}/auth/v1/token?grant_type=password`, { method: 'POST', headers: authHeaders(), body: { email, password } });
      if (r.status !== 200 || !isObj(r.body)) throw fromAuthError(r, 'signin');
      const a = await sessionFromTokenResponse(r.body, email.split('@')[0] || 'Member');
      setAuth(a, true);
      return publicSession(a);
    },

    async signOut() {
      const cur = load();
      if (cur) {
        // Best effort: end this session at the server too. Signing out locally never waits on it failing.
        try {
          await plainSend(`${cfg.url}/auth/v1/logout?scope=local`, { method: 'POST', headers: authHeaders(cur.accessToken) });
        } catch {
          /* ignore */
        }
      }
      setAuth(null, true);
    },

    onSessionChange(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    async updateProfile(input) {
      const { userId } = await needUser();
      const n = validateDisplayName(input?.displayName);
      if (!n.ok) throw invalid(n.errors);
      const out = rows<{ display_name: string }>(await rest(`profiles?id=eq.${userId}`, { method: 'PATCH', body: { display_name: n.value }, prefer: 'return=representation' }))[0];
      if (!out) throw new BackendError('unauthenticated', 'Please sign in to continue.');
      const cur = load();
      if (!cur) throw new BackendError('unauthenticated', 'Please sign in to continue.');
      setAuth({ ...cur, user: { ...cur.user, displayName: out.display_name } }, true);
      return { ...(load() as StoredAuth).user };
    },

    async deleteAccount() {
      const { token } = await requireToken();
      let r: Reply;
      try {
        r = await send(`${apiBase}/account/delete`, { method: 'POST', body: {}, headers: { authorization: `Bearer ${token}` } });
      } catch {
        throw new BackendError('unexpected', 'We couldn’t reach the server to delete your account. Nothing was changed. Try again.');
      }
      if (r.status !== 200) {
        const e = fromChatServer(r);
        // A missing or broken delete service must say so plainly rather than claim success.
        throw new BackendError(e.code === 'provider' ? 'unexpected' : e.code, e.code === 'provider' ? 'Account deletion isn’t available right now. Nothing was changed. Try again later.' : e.message);
      }
      setAuth(null, true);
    },

    async getUsage(): Promise<Usage> {
      await needUser();
      const r = rows<{ assistants: number; max_assistants: number; messages_24h: number; characters_24h: number | string }>(await rpc('my_usage', {}))[0];
      if (!r) throw new BackendError('unexpected', GENERIC);
      return { assistants: Number(r.assistants), maxAssistants: Number(r.max_assistants), messages24h: Number(r.messages_24h), characters24h: Number(r.characters_24h) };
    },

    // ---- Nexorans ----
    async listAssistants(): Promise<AssistantListItem[]> {
      const { userId } = await needUser();
      const [a, c] = await Promise.all([
        rest(`assistants?select=*&owner_id=eq.${userId}&order=created_at.desc`),
        rest(`conversations?select=assistant_id,updated_at&owner_id=eq.${userId}`),
      ]);
      const by = new Map<string, { n: number; last: string | null }>();
      for (const x of rows<{ assistant_id: string; updated_at: string }>(c)) {
        const e = by.get(x.assistant_id) ?? { n: 0, last: null };
        e.n += 1;
        if (!e.last || x.updated_at > e.last) e.last = x.updated_at;
        by.set(x.assistant_id, e);
      }
      return rows<AssistantRow>(a).map((r) => ({ ...toAssistant(r), conversationCount: by.get(r.id)?.n ?? 0, lastMessageAt: by.get(r.id)?.last ?? null }));
    },

    async getAssistant(id) {
      await needUser();
      return toAssistant(await ownAssistantRow(id));
    },

    async createAssistant(config) {
      const { userId } = await needUser();
      const v = validateAssistantConfig(config);
      if (!v.ok) throw invalid(v.errors);
      const out = rows<AssistantRow>(await rest('assistants', { method: 'POST', body: { ...configToRow(v.value), owner_id: userId }, prefer: 'return=representation' }))[0];
      if (!out) throw new BackendError('unexpected', GENERIC);
      return toAssistant(out);
    },

    async updateAssistant(id, config) {
      const { userId } = await needUser();
      if (!isUuid(id)) throw notFound();
      const v = validateAssistantConfig(config);
      if (!v.ok) throw invalid(v.errors);
      const out = rows<AssistantRow>(await rest(`assistants?id=eq.${id}&owner_id=eq.${userId}`, { method: 'PATCH', body: configToRow(v.value), prefer: 'return=representation' }))[0];
      if (!out) throw notFound();
      return toAssistant(out);
    },

    async deleteAssistant(id) {
      const { userId } = await needUser();
      if (!isUuid(id)) throw notFound();
      const out = rows<{ id: string }>(await rest(`assistants?id=eq.${id}&owner_id=eq.${userId}`, { method: 'DELETE', prefer: 'return=representation' }));
      if (!out.length) throw notFound();
    },

    // ---- Chat ----
    async getChatTarget(assistantId) {
      const { userId } = await needUser();
      return resolveTarget(userId, assistantId);
    },

    async listConversations(assistantId) {
      const { userId } = await needUser();
      await resolveTarget(userId, assistantId);
      return rows<ConversationRow>(await rest(`conversations?select=*&assistant_id=eq.${assistantId}&owner_id=eq.${userId}&order=updated_at.desc`)).map(toConversation);
    },

    async createConversation(assistantId) {
      const { userId } = await needUser();
      const t = await resolveTarget(userId, assistantId);
      if (t.kind === 'saved' && !t.available) throw new BackendError('unavailable', 'This Nexoran is no longer shared by its creator, so you can’t start a new conversation with it.');
      const out = rows<ConversationRow>(await rest('conversations', { method: 'POST', body: { assistant_id: assistantId, owner_id: userId, title: 'New conversation' }, prefer: 'return=representation' }))[0];
      if (!out) throw new BackendError('unexpected', GENERIC);
      return toConversation(out);
    },

    async getMessages(conversationId) {
      const { userId } = await needUser();
      if (!isUuid(conversationId)) throw notFound('that conversation');
      const [c, m] = await Promise.all([
        rest(`conversations?select=id&id=eq.${conversationId}&owner_id=eq.${userId}`),
        rest(`messages?select=*&conversation_id=eq.${conversationId}&order=created_at.asc,id.asc`),
      ]);
      if (!rows(c).length) throw notFound('that conversation');
      return rows<MessageRow>(m).map(toMessage);
    },

    async renameConversation(id, title) {
      const { userId } = await needUser();
      if (!isUuid(id)) throw notFound('that conversation');
      const t = validateConversationTitle(title);
      if (!t.ok) throw invalid(t.errors);
      const out = rows<ConversationRow>(await rest(`conversations?id=eq.${id}&owner_id=eq.${userId}`, { method: 'PATCH', body: { title: t.value }, prefer: 'return=representation' }))[0];
      if (!out) throw notFound('that conversation');
      return toConversation(out);
    },

    async deleteConversation(id) {
      const { userId } = await needUser();
      if (!isUuid(id)) throw notFound('that conversation');
      const out = rows<{ id: string }>(await rest(`conversations?id=eq.${id}&owner_id=eq.${userId}`, { method: 'DELETE', prefer: 'return=representation' }));
      if (!out.length) throw notFound('that conversation');
    },

    async sendMessage(conversationId, content, opts) {
      await needUser();
      const m = validateMessage(content);
      if (!m.ok) throw invalid(m.errors, m.errors.message);
      if (!isUuid(conversationId)) throw notFound('that conversation');
      const done = await callChat('send', { conversationId, message: m.value }, opts);
      return sendResult(conversationId, done.assistantMessageId, done.userMessageId);
    },

    async retryReply(conversationId, opts) {
      await needUser();
      if (!isUuid(conversationId)) throw notFound('that conversation');
      const done = await callChat('retry', { conversationId }, opts);
      return sendResult(conversationId, done.assistantMessageId, done.userMessageId);
    },

    // ---- Community ----
    async publish(assistantId, input: PublishInput) {
      await needUser();
      if (!isUuid(assistantId)) throw notFound();
      const v = validatePublish(input);
      if (!v.ok) throw invalid(v.errors);
      await rpc('publish_assistant', { p_assistant_id: assistantId, p_category: v.value.category, p_creator_name: v.value.creatorName, p_acknowledged: true });
      const l = (await listingRows([assistantId])).get(assistantId);
      if (!l) throw new BackendError('unexpected', GENERIC);
      return l;
    },

    async unpublish(assistantId) {
      await needUser();
      if (!isUuid(assistantId)) throw notFound();
      await rpc('unpublish_assistant', { p_assistant_id: assistantId });
    },

    async listListings(query: ListingQuery = {}) {
      const cat = query.category && (CATEGORIES as readonly string[]).includes(query.category) ? `&category=eq.${encodeURIComponent(query.category)}` : '';
      const all = rows<ListingRow>(await rest(`public_listings?select=*${cat}&order=save_count.desc,published_at.desc,name.asc&limit=1000`, { signedIn: false })).map(toListing);
      const q = (query.search ?? '').toLowerCase().trim();
      if (!q) return all;
      return all.filter((l) => [l.name, l.description, l.role, l.category, ...l.expertise].join(' ').toLowerCase().includes(q));
    },

    async getListing(id) {
      if (!isUuid(id)) throw noLongerShared();
      const l = (await listingRows([id])).get(id);
      if (!l) throw noLongerShared();
      return l;
    },

    async saveListing(id) {
      await needUser();
      if (!isUuid(id)) throw noLongerShared();
      await rpc('save_listing', { p_assistant_id: id });
    },

    async unsaveListing(id) {
      await needUser();
      if (!isUuid(id)) return;
      await rpc('unsave_listing', { p_assistant_id: id });
    },

    async listSaved(): Promise<SavedListing[]> {
      const { userId } = await needUser();
      const saves = rows<{ assistant_id: string; saved_at: string }>(await rest(`saves?select=assistant_id,saved_at&user_id=eq.${userId}&order=saved_at.desc`));
      const listings = await listingRows(saves.map((s) => s.assistant_id));
      return saves.map((s) => {
        const l = listings.get(s.assistant_id) ?? null;
        return { listing: l, assistantId: s.assistant_id, savedAt: s.saved_at, available: !!l };
      });
    },

    async reportListing(id, report) {
      await needUser();
      if (!isUuid(id)) throw noLongerShared();
      const v = validateReport(report);
      if (!v.ok) throw invalid(v.errors);
      await rpc('report_listing', { p_assistant_id: id, p_reason: v.value.reason, p_details: v.value.details });
    },
  };

  return backend;
}
