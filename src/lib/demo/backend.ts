/**
 * The browser-only demo implementation of the Backend contract.
 *
 * Everything lives in this browser (localStorage by default) and there is NO
 * real security here: anyone with the browser's developer tools can read the
 * data, including the instructions of saved community Nexorans. It exists so
 * the whole product can be used and tested before a real backend is connected.
 * The rules in src/lib/backend.ts are still enforced here, and the tests in
 * tests/backend.test.ts are the executable specification for the Supabase
 * implementation to match.
 */
import { BackendError } from '../backend.ts';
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
import { DEMO_STORAGE_KEYS } from '../backend.ts';
import { ProviderError } from '../provider.ts';
import type { ChatProvider } from '../provider.ts';
import { buildSystemPrompt, trimHistory } from '../prompt.ts';
import { titleFromMessage } from '../format.ts';
import { SAMPLE_OWNER_ID, LIMITS, isSampleOwner } from '../types.ts';
import type { Assistant, AssistantConfig, Conversation, Message, PublicListing, ReportReason, SavedListing, Usage, User } from '../types.ts';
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
import { safeStorage } from '../storage.ts';
import { SAMPLES } from './samples.ts';

export interface DemoBackendOptions {
  provider: ChatProvider;
  /** Where the demo database lives. Defaults to a safe wrapper over localStorage that falls back to memory. */
  storage?: KeyValueStorage;
  /** Where the session lives. Defaults to the same storage. */
  sessionStorage?: KeyValueStorage;
  /** Clock and randomness are injectable so tests are deterministic. */
  now?: () => number;
  random?: () => number;
  /** Session lifetime. Default 8 hours. */
  sessionTtlMs?: number;
  /** Seed the built-in sample Nexorans (default true). */
  seed?: boolean;
}

interface StoredUser {
  id: string;
  email: string;
  displayName: string;
  createdAt: string;
  salt: string;
  hash: string;
}
type StoredAssistant = Assistant & { creatorName: string | null };
interface Save {
  userId: string;
  assistantId: string;
  savedAt: string;
}
interface Report {
  id: string;
  userId: string;
  assistantId: string;
  reason: ReportReason;
  details: string;
  createdAt: string;
}
interface EventRec {
  userId: string;
  at: number;
  kind: 'message' | 'report';
  chars: number;
}
interface Db {
  v: 1;
  users: StoredUser[];
  assistants: StoredAssistant[];
  conversations: Conversation[];
  messages: Message[];
  saves: Save[];
  reports: Report[];
  events: EventRec[];
}

const DEFAULT_TITLE = 'New conversation';
const DAY = 24 * 60 * 60 * 1000;
const REPORTS_PER_HOUR = 5;
const SIGNIN_FAILED = 'Email or password is incorrect.';

const emptyDb = (): Db => ({ v: 1, users: [], assistants: [], conversations: [], messages: [], saves: [], reports: [], events: [] });

/** cyrb53: a small non-cryptographic hash, used only where WebCrypto is unavailable (insecure pages). Demo only. */
function fallbackHash(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}

async function hashPassword(salt: string, password: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return `f:${fallbackHash(`${salt}:${password}`)}`;
  const bytes = new TextEncoder().encode(`${salt}:${password}`);
  const digest = await subtle.digest('SHA-256', bytes);
  return `s:${[...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
}

const invalid = (fields: FieldErrors, message = 'Check the highlighted fields and try again.'): BackendError => new BackendError('invalid', message, { fields });

const providerMessage = (e: ProviderError): string => {
  switch (e.code) {
    case 'rate_limited':
      return 'The model provider is busy right now. Wait a moment and try again.';
    case 'timeout':
      return 'The reply took too long. Try again.';
    case 'bad_response':
      return 'The model sent back something unusable. Try again.';
    case 'aborted':
      return 'Cancelled.';
    default:
      return e.message || 'The model provider is unavailable right now. Try again in a moment.';
  }
};

export function createDemoBackend(options: DemoBackendOptions): Backend {
  const provider = options.provider;
  const dbStore = options.storage ?? safeStorage('local');
  const sessionStore = options.sessionStorage ?? dbStore;
  const now = options.now ?? (() => Date.now());
  const random = options.random ?? Math.random;
  const ttl = options.sessionTtlMs ?? 8 * 60 * 60 * 1000;
  const seed = options.seed ?? true;
  let counter = 0;

  const iso = (t: number = now()): string => new Date(t).toISOString();
  const newId = (prefix: string): string => `${prefix}_${now().toString(36)}${Math.floor(random() * 36 ** 4).toString(36).padStart(4, '0')}${(counter++).toString(36)}`;

  // ---- storage ---------------------------------------------------------------
  const ensureSamples = (db: Db): void => {
    if (!seed) return;
    for (const s of SAMPLES) {
      const id = `sample-${s.slug}`;
      if (db.assistants.some((a) => a.id === id)) continue;
      db.assistants.push({
        ...s.config,
        id,
        ownerId: SAMPLE_OWNER_ID,
        visibility: 'public',
        category: s.category,
        createdAt: s.publishedAt,
        updatedAt: s.publishedAt,
        publishedAt: s.publishedAt,
        creatorName: s.creatorName,
      });
    }
  };

  const load = (): Db => {
    let db = emptyDb();
    try {
      const raw = dbStore.getItem(DEMO_STORAGE_KEYS.db);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<Db>;
        if (parsed && parsed.v === 1 && Array.isArray(parsed.users) && Array.isArray(parsed.assistants) && Array.isArray(parsed.conversations) && Array.isArray(parsed.messages)) {
          db = { ...emptyDb(), ...parsed } as Db;
        }
      }
    } catch {
      db = emptyDb();
    }
    ensureSamples(db);
    return db;
  };

  const save = (db: Db): void => {
    const cutoff = now() - DAY;
    db.events = db.events.filter((e) => e.at >= cutoff);
    try {
      dbStore.setItem(DEMO_STORAGE_KEYS.db, JSON.stringify(db));
    } catch {
      throw new BackendError('unexpected', 'Your browser could not save this. Storage may be full or blocked.');
    }
  };

  // ---- session -----------------------------------------------------------------
  const listeners = new Set<(s: Session | null) => void>();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const publicUser = (u: StoredUser): User => ({ id: u.id, email: u.email, displayName: u.displayName, createdAt: u.createdAt });

  const readSession = (): Session | null => {
    let rec: { userId?: string; expiresAt?: number } | null = null;
    try {
      const raw = sessionStore.getItem(DEMO_STORAGE_KEYS.session);
      rec = raw ? (JSON.parse(raw) as { userId?: string; expiresAt?: number }) : null;
    } catch {
      rec = null;
    }
    if (!rec || typeof rec.userId !== 'string' || typeof rec.expiresAt !== 'number') return null;
    if (now() >= rec.expiresAt) {
      sessionStore.removeItem(DEMO_STORAGE_KEYS.session);
      return null;
    }
    const user = load().users.find((u) => u.id === rec.userId);
    if (!user) {
      sessionStore.removeItem(DEMO_STORAGE_KEYS.session);
      return null;
    }
    return { user: publicUser(user), expiresAt: iso(rec.expiresAt) };
  };

  const emit = (s: Session | null): void => {
    for (const l of [...listeners]) {
      try {
        l(s);
      } catch {
        /* a listener must not break the others */
      }
    }
  };

  const schedule = (s: Session | null): void => {
    if (timer) clearTimeout(timer);
    timer = undefined;
    if (!s) return;
    const ms = Math.min(Math.max(new Date(s.expiresAt).getTime() - now() + 50, 0), 2 ** 31 - 1);
    timer = setTimeout(() => {
      const cur = readSession();
      if (!cur) emit(null);
      else schedule(cur);
    }, ms);
    (timer as { unref?: () => void }).unref?.();
  };

  const startSession = (user: StoredUser): Session => {
    const expiresAt = now() + ttl;
    sessionStore.setItem(DEMO_STORAGE_KEYS.session, JSON.stringify({ userId: user.id, expiresAt }));
    const s: Session = { user: publicUser(user), expiresAt: iso(expiresAt) };
    schedule(s);
    emit(s);
    return s;
  };

  const endSession = (): void => {
    sessionStore.removeItem(DEMO_STORAGE_KEYS.session);
    schedule(null);
    emit(null);
  };

  // Another tab signed in or out.
  const target = globalThis as unknown as { addEventListener?: (t: string, l: (e: { key: string | null }) => void) => void };
  target.addEventListener?.('storage', (e) => {
    if (e.key === DEMO_STORAGE_KEYS.session || e.key === null) {
      const s = readSession();
      schedule(s);
      emit(s);
    }
  });

  const requireUser = (db: Db): StoredUser => {
    const s = readSession();
    if (!s) throw new BackendError('unauthenticated', 'Please sign in to continue.');
    const u = db.users.find((x) => x.id === s.user.id);
    if (!u) throw new BackendError('unauthenticated', 'Please sign in to continue.');
    return u;
  };

  // ---- helpers --------------------------------------------------------------------
  const toAssistant = (a: StoredAssistant): Assistant => {
    const { creatorName: _c, ...rest } = a;
    return { ...rest, expertise: [...a.expertise], personality: [...a.personality], capabilities: [...a.capabilities], model: { ...a.model } };
  };

  const saveCountOf = (db: Db, assistantId: string): number => db.saves.filter((s) => s.assistantId === assistantId).length;

  /** The only place a PublicListing is built. It copies a fixed list of fields, so nothing private can leak by accident. */
  const toListing = (db: Db, a: StoredAssistant): PublicListing => ({
    id: a.id,
    name: a.name,
    description: a.description,
    role: a.role,
    purpose: a.purpose,
    category: a.category ?? 'Other',
    expertise: [...a.expertise],
    personality: [...a.personality],
    capabilities: [...a.capabilities],
    creatorName: a.creatorName ?? 'Nexora member',
    sample: isSampleOwner(a.ownerId),
    publishedAt: a.publishedAt ?? a.updatedAt,
    saveCount: saveCountOf(db, a.id),
  });

  const publicAssistant = (db: Db, id: string): StoredAssistant | undefined => db.assistants.find((a) => a.id === id && a.visibility === 'public' && a.category !== null);

  const ownAssistant = (db: Db, user: StoredUser, id: string): StoredAssistant => {
    const a = db.assistants.find((x) => x.id === id && x.ownerId === user.id);
    if (!a) throw new BackendError('not_found', 'We couldn’t find that Nexoran. It may have been deleted.');
    return a;
  };

  type Resolved = { kind: 'own'; a: StoredAssistant } | { kind: 'saved'; a: StoredAssistant | undefined; save: Save };
  const resolve = (db: Db, user: StoredUser, assistantId: string): Resolved | null => {
    const own = db.assistants.find((x) => x.id === assistantId && x.ownerId === user.id);
    if (own) return { kind: 'own', a: own };
    const sv = db.saves.find((s) => s.userId === user.id && s.assistantId === assistantId);
    if (sv) return { kind: 'saved', a: publicAssistant(db, assistantId), save: sv };
    return null;
  };
  const NOT_FOUND = (what = 'that Nexoran'): BackendError => new BackendError('not_found', `We couldn’t find ${what}. It may have been deleted.`);

  const ownConversation = (db: Db, user: StoredUser, id: string): Conversation => {
    const c = db.conversations.find((x) => x.id === id && x.ownerId === user.id);
    if (!c) throw NOT_FOUND('that conversation');
    return c;
  };

  const rateCheck = (db: Db, user: StoredUser): void => {
    const since = now() - LIMITS.windowSeconds * 1000;
    const recent = db.events.filter((e) => e.userId === user.id && e.kind === 'message' && e.at > since).sort((a, b) => a.at - b.at);
    if (recent.length >= LIMITS.messagesPerWindow) {
      const wait = Math.max(1, Math.ceil((recent[0].at + LIMITS.windowSeconds * 1000 - now()) / 1000));
      throw new BackendError('rate_limited', `You’re sending messages quickly. Try again in ${wait} second${wait === 1 ? '' : 's'}.`, { retryAfterSeconds: wait });
    }
  };

  const removeConversations = (db: Db, pred: (c: Conversation) => boolean): void => {
    const gone = new Set(db.conversations.filter(pred).map((c) => c.id));
    db.conversations = db.conversations.filter((c) => !gone.has(c.id));
    db.messages = db.messages.filter((m) => !gone.has(m.conversationId));
  };

  /** Runs the provider for the last message of a conversation and stores the reply. */
  const reply = async (conversationId: string, userId: string, opts: SendOptions | undefined): Promise<SendResult> => {
    // Read what the model needs, then call it without holding any database state.
    let db = load();
    const user = db.users.find((u) => u.id === userId);
    if (!user) throw new BackendError('unauthenticated', 'Please sign in to continue.');
    const conv = ownConversation(db, user, conversationId);
    const res = resolve(db, user, conv.assistantId);
    if (!res) throw NOT_FOUND();
    if (!res.a) throw new BackendError('unavailable', 'This Nexoran is no longer shared by its creator, so you can read the conversation but not add to it.');
    const thread = db.messages.filter((m) => m.conversationId === conv.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const last = thread[thread.length - 1];
    if (!last || last.role !== 'user') throw new BackendError('invalid', 'There is nothing to reply to.');
    const system = buildSystemPrompt(res.a);
    const history = trimHistory(thread.slice(0, -1).map((m) => ({ role: m.role, content: m.content })));

    let text: string;
    try {
      const out = await provider.complete({ system, history, message: last.content, signal: opts?.signal, onPartial: opts?.onPartial });
      text = out.text;
    } catch (e) {
      if (e instanceof ProviderError) throw new BackendError('provider', providerMessage(e), { provider: e.code });
      throw new BackendError('unexpected', 'Something went wrong while getting a reply. Try again.');
    }
    if (typeof text !== 'string' || !text.trim()) throw new BackendError('provider', providerMessage(new ProviderError('bad_response', '')), { provider: 'bad_response' });

    db = load();
    const stillThere = db.conversations.find((c) => c.id === conv.id && c.ownerId === userId);
    if (!stillThere) throw NOT_FOUND('that conversation');
    const at = iso();
    const assistantMessage: Message = { id: newId('msg'), conversationId: conv.id, role: 'assistant', content: text, demo: provider.kind === 'demo', createdAt: at };
    db.messages.push(assistantMessage);
    stillThere.updatedAt = at;
    db.events.push({ userId, at: now(), kind: 'message', chars: text.length });
    save(db);
    return { conversation: { ...stillThere }, userMessage: { ...last }, assistantMessage };
  };

  // ---- the Backend ----------------------------------------------------------------
  const backend: Backend = {
    mode: 'demo',

    async getSession() {
      const s = readSession();
      schedule(s);
      return s;
    },

    async signUp(input: SignUpInput) {
      const v = validateSignUp(input);
      if (!v.ok) throw invalid(v.errors);
      const db = load();
      if (db.users.some((u) => u.email === v.value.email)) throw new BackendError('conflict', 'An account with this email already exists. Try signing in instead.', { fields: { email: 'An account with this email already exists.' } });
      const salt = newId('salt');
      const user: StoredUser = { id: newId('usr'), email: v.value.email, displayName: v.value.displayName, createdAt: iso(), salt, hash: await hashPassword(salt, v.value.password) };
      const fresh = load();
      if (fresh.users.some((u) => u.email === user.email)) throw new BackendError('conflict', 'An account with this email already exists. Try signing in instead.', { fields: { email: 'An account with this email already exists.' } });
      fresh.users.push(user);
      save(fresh);
      return startSession(user);
    },

    async signIn(input) {
      const email = normaliseEmail(input?.email);
      const password = typeof input?.password === 'string' ? input.password : '';
      if (emailError(email) || passwordError(password) === 'Enter a password.') throw new BackendError('unauthenticated', SIGNIN_FAILED);
      const user = load().users.find((u) => u.email === email);
      // Hash even when the account is missing, so timing does not reveal which emails exist.
      const given = await hashPassword(user?.salt ?? 'no-such-user', password);
      if (!user || given !== user.hash) throw new BackendError('unauthenticated', SIGNIN_FAILED);
      return startSession(user);
    },

    async signOut() {
      endSession();
    },

    onSessionChange(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    async updateProfile(input) {
      const db = load();
      const user = requireUser(db);
      const n = validateDisplayName(input?.displayName);
      if (!n.ok) throw invalid(n.errors);
      user.displayName = n.value;
      save(db);
      const s = readSession();
      schedule(s);
      emit(s);
      return publicUser(user);
    },

    async deleteAccount() {
      const db = load();
      const user = requireUser(db);
      const mine = new Set(db.assistants.filter((a) => a.ownerId === user.id).map((a) => a.id));
      db.assistants = db.assistants.filter((a) => !mine.has(a.id));
      removeConversations(db, (c) => c.ownerId === user.id || mine.has(c.assistantId));
      db.saves = db.saves.filter((s) => s.userId !== user.id && !mine.has(s.assistantId));
      db.reports = db.reports.filter((r) => r.userId !== user.id && !mine.has(r.assistantId));
      db.events = db.events.filter((e) => e.userId !== user.id);
      db.users = db.users.filter((u) => u.id !== user.id);
      save(db);
      endSession();
    },

    async getUsage(): Promise<Usage> {
      const db = load();
      const user = requireUser(db);
      const since = now() - DAY;
      const ev = db.events.filter((e) => e.userId === user.id && e.kind === 'message' && e.at >= since);
      return {
        assistants: db.assistants.filter((a) => a.ownerId === user.id).length,
        maxAssistants: LIMITS.maxAssistants,
        messages24h: ev.length,
        characters24h: ev.reduce((n, e) => n + e.chars, 0),
      };
    },

    // ---- Nexorans ----
    async listAssistants(): Promise<AssistantListItem[]> {
      const db = load();
      const user = requireUser(db);
      return db.assistants
        .filter((a) => a.ownerId === user.id)
        .reverse()
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((a) => {
          const convs = db.conversations.filter((c) => c.assistantId === a.id && c.ownerId === user.id);
          const last = convs.map((c) => c.updatedAt).sort().pop() ?? null;
          return { ...toAssistant(a), conversationCount: convs.length, lastMessageAt: last };
        });
    },

    async getAssistant(id) {
      const db = load();
      return toAssistant(ownAssistant(db, requireUser(db), id));
    },

    async createAssistant(config: AssistantConfig) {
      const db = load();
      const user = requireUser(db);
      const v = validateAssistantConfig(config);
      if (!v.ok) throw invalid(v.errors);
      if (db.assistants.filter((a) => a.ownerId === user.id).length >= LIMITS.maxAssistants) {
        throw new BackendError('limit', `You’ve reached the limit of ${LIMITS.maxAssistants} Nexorans. Delete one to make room.`);
      }
      const at = iso();
      const a: StoredAssistant = { ...v.value, id: newId('nxr'), ownerId: user.id, visibility: 'private', category: null, createdAt: at, updatedAt: at, publishedAt: null, creatorName: null };
      db.assistants.push(a);
      save(db);
      return toAssistant(a);
    },

    async updateAssistant(id, config) {
      const db = load();
      const a = ownAssistant(db, requireUser(db), id);
      const v = validateAssistantConfig(config);
      if (!v.ok) throw invalid(v.errors);
      Object.assign(a, v.value, { updatedAt: iso() });
      save(db);
      return toAssistant(a);
    },

    async deleteAssistant(id) {
      const db = load();
      const user = requireUser(db);
      ownAssistant(db, user, id);
      db.assistants = db.assistants.filter((a) => a.id !== id);
      // The owner's conversations go with it. Savers keep their own history (readable, no new messages).
      removeConversations(db, (c) => c.assistantId === id && c.ownerId === user.id);
      db.reports = db.reports.filter((r) => r.assistantId !== id);
      save(db);
    },

    // ---- Chat ----
    async getChatTarget(assistantId): Promise<ChatTarget> {
      const db = load();
      const user = requireUser(db);
      const r = resolve(db, user, assistantId);
      if (!r) throw NOT_FOUND();
      if (r.kind === 'own') return { kind: 'own', assistant: toAssistant(r.a) };
      return { kind: 'saved', listing: r.a ? toListing(db, r.a) : null, assistantId, available: !!r.a, savedAt: r.save.savedAt };
    },

    async listConversations(assistantId) {
      const db = load();
      const user = requireUser(db);
      if (!resolve(db, user, assistantId)) throw NOT_FOUND();
      return db.conversations
        .filter((c) => c.assistantId === assistantId && c.ownerId === user.id)
        .reverse()
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .map((c) => ({ ...c }));
    },

    async createConversation(assistantId) {
      const db = load();
      const user = requireUser(db);
      const r = resolve(db, user, assistantId);
      if (!r) throw NOT_FOUND();
      if (r.kind === 'saved' && !r.a) throw new BackendError('unavailable', 'This Nexoran is no longer shared by its creator, so you can’t start a new conversation with it.');
      const at = iso();
      const c: Conversation = { id: newId('cnv'), assistantId, ownerId: user.id, title: DEFAULT_TITLE, createdAt: at, updatedAt: at };
      db.conversations.push(c);
      save(db);
      return { ...c };
    },

    async getMessages(conversationId) {
      const db = load();
      const c = ownConversation(db, requireUser(db), conversationId);
      return db.messages
        .filter((m) => m.conversationId === c.id)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        .map((m) => ({ ...m }));
    },

    async renameConversation(id, title) {
      const db = load();
      const c = ownConversation(db, requireUser(db), id);
      const t = validateConversationTitle(title);
      if (!t.ok) throw invalid(t.errors);
      c.title = t.value;
      save(db);
      return { ...c };
    },

    async deleteConversation(id) {
      const db = load();
      const c = ownConversation(db, requireUser(db), id);
      removeConversations(db, (x) => x.id === c.id);
      save(db);
    },

    async sendMessage(conversationId, content, opts) {
      const db = load();
      const user = requireUser(db);
      const m = validateMessage(content);
      if (!m.ok) throw invalid(m.errors, m.errors.message);
      const conv = ownConversation(db, user, conversationId);
      const res = resolve(db, user, conv.assistantId);
      if (!res) throw NOT_FOUND();
      if (!res.a) throw new BackendError('unavailable', 'This Nexoran is no longer shared by its creator, so you can read the conversation but not add to it.');
      rateCheck(db, user);
      const at = iso();
      const userMessage: Message = { id: newId('msg'), conversationId: conv.id, role: 'user', content: m.value, demo: false, createdAt: at };
      const first = !db.messages.some((x) => x.conversationId === conv.id);
      db.messages.push(userMessage);
      conv.updatedAt = at;
      if (first && conv.title === DEFAULT_TITLE) conv.title = titleFromMessage(m.value);
      db.events.push({ userId: user.id, at: now(), kind: 'message', chars: m.value.length });
      save(db);
      return reply(conv.id, user.id, opts);
    },

    async retryReply(conversationId, opts) {
      const db = load();
      const user = requireUser(db);
      ownConversation(db, user, conversationId);
      return reply(conversationId, user.id, opts);
    },

    // ---- Community ----
    async publish(assistantId, input: PublishInput) {
      const db = load();
      const user = requireUser(db);
      const a = ownAssistant(db, user, assistantId);
      const v = validatePublish(input);
      if (!v.ok) throw invalid(v.errors);
      a.visibility = 'public';
      a.category = v.value.category;
      a.creatorName = v.value.creatorName;
      a.publishedAt = a.publishedAt ?? iso();
      a.updatedAt = iso();
      save(db);
      return toListing(db, a);
    },

    async unpublish(assistantId) {
      const db = load();
      const a = ownAssistant(db, requireUser(db), assistantId);
      a.visibility = 'private';
      a.publishedAt = null;
      a.updatedAt = iso();
      save(db);
    },

    async listListings(query: ListingQuery = {}) {
      const db = load();
      const q = (query.search ?? '').toLowerCase().trim();
      return db.assistants
        .filter((a) => a.visibility === 'public' && a.category !== null)
        .filter((a) => !query.category || a.category === query.category)
        .filter((a) => !q || [a.name, a.description, a.role, a.category ?? '', ...a.expertise].join(' ').toLowerCase().includes(q))
        .map((a) => toListing(db, a))
        .sort((a, b) => b.saveCount - a.saveCount || b.publishedAt.localeCompare(a.publishedAt) || a.name.localeCompare(b.name));
    },

    async getListing(id) {
      const db = load();
      const a = publicAssistant(db, id);
      if (!a) throw new BackendError('not_found', 'We couldn’t find that Nexoran. It may no longer be shared.');
      return toListing(db, a);
    },

    async saveListing(id) {
      const db = load();
      const user = requireUser(db);
      const a = publicAssistant(db, id);
      if (!a) throw new BackendError('not_found', 'We couldn’t find that Nexoran. It may no longer be shared.');
      if (a.ownerId === user.id) throw new BackendError('forbidden', 'This is your own Nexoran, so there is nothing to save.');
      if (!db.saves.some((s) => s.userId === user.id && s.assistantId === id)) {
        db.saves.push({ userId: user.id, assistantId: id, savedAt: iso() });
        save(db);
      }
    },

    async unsaveListing(id) {
      const db = load();
      const user = requireUser(db);
      db.saves = db.saves.filter((s) => !(s.userId === user.id && s.assistantId === id));
      save(db);
    },

    async listSaved(): Promise<SavedListing[]> {
      const db = load();
      const user = requireUser(db);
      return db.saves
        .filter((s) => s.userId === user.id)
        .sort((a, b) => b.savedAt.localeCompare(a.savedAt))
        .map((s) => {
          const a = publicAssistant(db, s.assistantId);
          return { listing: a ? toListing(db, a) : null, assistantId: s.assistantId, savedAt: s.savedAt, available: !!a };
        });
    },

    async reportListing(id, report) {
      const db = load();
      const user = requireUser(db);
      const a = publicAssistant(db, id);
      if (!a) throw new BackendError('not_found', 'We couldn’t find that Nexoran. It may no longer be shared.');
      if (a.ownerId === user.id) throw new BackendError('forbidden', 'You can’t report your own Nexoran.');
      const v = validateReport(report);
      if (!v.ok) throw invalid(v.errors);
      const since = now() - 60 * 60 * 1000;
      if (db.events.filter((e) => e.userId === user.id && e.kind === 'report' && e.at > since).length >= REPORTS_PER_HOUR) {
        throw new BackendError('rate_limited', 'You’ve sent several reports in the last hour. Please try again later.', { retryAfterSeconds: 3600 });
      }
      db.reports.push({ id: newId('rep'), userId: user.id, assistantId: id, reason: v.value.reason, details: v.value.details, createdAt: iso() });
      db.events.push({ userId: user.id, at: now(), kind: 'report', chars: 0 });
      save(db);
    },
  };

  // Resume expiry tracking for a session that survived a page reload.
  schedule(readSession());
  return backend;
}
