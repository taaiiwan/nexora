/**
 * The Supabase backend, tested against a fake fetch that plays GoTrue,
 * PostgREST and the chat server. These tests prove what THIS code sends and
 * how it reads answers. They do not prove the live service: row level security
 * is checked separately in the database (see docs/DATABASE.md).
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSupabaseBackend } from '../src/lib/supabase/backend.ts';
import { ConfigError, parseSupabaseConfig } from '../src/lib/supabase/config.ts';
import { probeServerProvider } from '../src/lib/supabase/provider.ts';
import { BackendError, STORAGE_KEYS } from '../src/lib/backend.ts';
import { draftFromGuided, emptyGuidedAnswers } from '../src/lib/drafter.ts';
import { memoryStorage } from '../src/lib/storage.ts';
import type { AssistantConfig } from '../src/lib/types.ts';

const URL_ = 'https://proj.supabase.co';
const KEY = 'sb_publishable_TESTKEYTESTKEY123456';
const UID = '11111111-1111-4111-8111-111111111111';
const AID = '22222222-2222-4222-8222-222222222222';
const CID = '33333333-3333-4333-8333-333333333333';
const M1 = '44444444-4444-4444-8444-444444444444';
const M2 = '55555555-5555-4555-8555-555555555555';

interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
}
type Answer = { status?: number; body?: unknown; raw?: string };
type Handler = (c: Call) => Answer | undefined;

function fakeFetch(handler: Handler) {
  const calls: Call[] = [];
  const f = (async (url: string, init: RequestInit = {}) => {
    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries((init.headers ?? {}) as Record<string, string>)) headers[k.toLowerCase()] = v;
    const call: Call = { url, method: init.method ?? 'GET', headers, body: init.body ? JSON.parse(String(init.body)) : undefined };
    calls.push(call);
    const a = handler(call) ?? { status: 500, body: { message: 'unhandled' } };
    const text = a.raw ?? (a.body === undefined ? '' : JSON.stringify(a.body));
    const status = a.status ?? 200;
    return new Response(status === 204 ? null : text, { status });
  }) as unknown as typeof fetch;
  return { f, calls };
}

const tokenBody = (n = 1, expiresIn = 3600) => ({
  access_token: `access-token-${n}`,
  refresh_token: `refresh-token-${n}`,
  expires_in: expiresIn,
  user: { id: UID, email: 'ada@example.com', created_at: '2026-12-01T00:00:00Z', user_metadata: { display_name: 'Ada' } },
});

function config(): AssistantConfig {
  const a = emptyGuidedAnswers();
  Object.assign(a, { helpWith: 'Help students revise maths', audience: 'Students', name: 'Maths Guide' });
  return draftFromGuided(a);
}

const assistantRow = (over: Record<string, unknown> = {}) => ({
  id: AID, owner_id: UID, name: 'Maths Guide', description: 'd', role: 'r', purpose: 'p', audience: '', knowledge: '',
  expertise: ['algebra'], personality: ['calm'], reply_length: 'balanced', reply_format: 'plain', style_notes: '',
  capabilities: ['explain'], dos: '', donts: '', instructions: 'Be a patient maths tutor for students.', model_name: null,
  visibility: 'private', category: null, published_at: null, created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-01T10:00:00Z', ...over,
});

const listingRow = (over: Record<string, unknown> = {}) => ({
  id: AID, name: 'Maths Guide', description: 'd', role: 'Tutor', purpose: 'p', category: 'Learning', expertise: ['algebra'],
  personality: ['calm'], capabilities: ['explain'], creator_name: 'Ada', sample: false, published_at: '2026-12-02T00:00:00Z', save_count: 3, ...over,
});

/** A backend with a session already stored, so tests start signed in. */
function signedIn(handler: Handler, opts: { expiresInS?: number; clock?: { t: number } } = {}) {
  const storage = memoryStorage();
  const clock = opts.clock ?? { t: Date.UTC(2026, 11, 14, 12, 0, 0) };
  storage.setItem(
    STORAGE_KEYS.auth,
    JSON.stringify({
      accessToken: 'access-token-1',
      refreshToken: 'refresh-token-1',
      expiresAt: Math.floor(clock.t / 1000) + (opts.expiresInS ?? 3600),
      user: { id: UID, email: 'ada@example.com', displayName: 'Ada', createdAt: '2026-12-01T00:00:00Z' },
    }),
  );
  const fx = fakeFetch(handler);
  const backend = createSupabaseBackend({ url: URL_, publishableKey: KEY, fetch: fx.f, storage, now: () => clock.t });
  return { backend, storage, clock, ...fx };
}

async function rejects(p: Promise<unknown>, code: string, message?: RegExp): Promise<BackendError> {
  try {
    await p;
  } catch (e) {
    assert.ok(e instanceof BackendError, `expected a BackendError, got ${String(e)}`);
    assert.equal(e.code, code);
    if (message) assert.match(e.message, message);
    return e;
  }
  assert.fail(`expected ${code}, but it resolved`);
}

// ---- configuration --------------------------------------------------------------------------

test('config accepts the project address and a publishable key only', () => {
  assert.deepEqual(parseSupabaseConfig('https://proj.supabase.co/', KEY), { url: URL_, publishableKey: KEY });
  assert.throws(() => parseSupabaseConfig('http://proj.supabase.co', KEY), ConfigError);
  assert.throws(() => parseSupabaseConfig('https://proj.supabase.co/rest/v1', KEY), ConfigError);
  assert.throws(() => parseSupabaseConfig('https://u:p@proj.supabase.co', KEY), ConfigError);
  assert.throws(() => parseSupabaseConfig(URL_, 'sb_secret_abcdefghijklmnop'), ConfigError);
  assert.throws(() => parseSupabaseConfig(URL_, 'eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.abcdefghij'), ConfigError);
  const e = (() => {
    try {
      parseSupabaseConfig(URL_, 'sb_secret_SHOULDNOTBEECHOED');
    } catch (x) {
      return x as Error;
    }
    return new Error('none');
  })();
  assert.doesNotMatch(e.message, /SHOULDNOTBEECHOED/, 'an error must never echo a key');
});

// ---- accounts -------------------------------------------------------------------------------

test('signIn: sends the publishable key as apikey only, reads the profile, stores the session', async () => {
  const storage = memoryStorage();
  const { f, calls } = fakeFetch((c) => {
    if (c.url.includes('/auth/v1/token?grant_type=password')) return { body: tokenBody() };
    if (c.url.includes('/rest/v1/profiles')) return { body: [{ display_name: 'Ada Lovelace', created_at: '2026-12-01T00:00:00Z' }] };
    return undefined;
  });
  const b = createSupabaseBackend({ url: URL_, publishableKey: KEY, fetch: f, storage });
  const seen: Array<string | null> = [];
  b.onSessionChange((s) => seen.push(s ? s.user.email : null));
  const s = await b.signIn({ email: '  ADA@Example.com ', password: 'correct horse' });
  assert.equal(s.user.email, 'ada@example.com');
  assert.equal(s.user.displayName, 'Ada Lovelace', 'the profile row is the home of the display name');
  assert.deepEqual(seen, ['ada@example.com']);
  assert.deepEqual(calls[0].body, { email: 'ada@example.com', password: 'correct horse' });
  assert.equal(calls[0].headers.apikey, KEY);
  assert.equal(calls[0].headers.authorization, undefined, 'the publishable key must not be sent as a bearer token');
  assert.equal(calls[1].headers.authorization, 'Bearer access-token-1');
  assert.ok(storage.getItem(STORAGE_KEYS.auth));
  // a "reload": a new backend on the same storage is signed in without any request
  const again = createSupabaseBackend({ url: URL_, publishableKey: KEY, fetch: fakeFetch(() => undefined).f, storage });
  assert.equal((await again.getSession())?.user.email, 'ada@example.com');
});

test('signIn: wrong password and unconfirmed email give safe, specific messages; nothing is stored', async () => {
  const storage = memoryStorage();
  let code = 'invalid_credentials';
  const { f } = fakeFetch(() => ({ status: 400, body: { error_code: code, msg: 'raw server text' } }));
  const b = createSupabaseBackend({ url: URL_, publishableKey: KEY, fetch: f, storage });
  const e = await rejects(b.signIn({ email: 'ada@example.com', password: 'nope-nope' }), 'unauthenticated', /^Email or password is incorrect\.$/);
  assert.doesNotMatch(e.message, /raw server text/);
  code = 'email_not_confirmed';
  await rejects(b.signIn({ email: 'ada@example.com', password: 'nope-nope' }), 'unauthenticated', /Confirm your email/);
  assert.equal(storage.getItem(STORAGE_KEYS.auth), null);
  // malformed input never reaches the network
  const quiet = fakeFetch(() => undefined);
  const b2 = createSupabaseBackend({ url: URL_, publishableKey: KEY, fetch: quiet.f, storage });
  await rejects(b2.signIn({ email: 'not-an-email', password: 'x' }), 'unauthenticated', /^Email or password is incorrect\.$/);
  assert.equal(quiet.calls.length, 0);
});

test('signUp: validates first, sends the display name as metadata, signs in when a session comes back', async () => {
  const quiet = fakeFetch(() => undefined);
  const b0 = createSupabaseBackend({ url: URL_, publishableKey: KEY, fetch: quiet.f, storage: memoryStorage() });
  const bad = await rejects(b0.signUp({ email: 'x', password: 'short', displayName: '' }), 'invalid');
  assert.ok(bad.fields?.email && bad.fields?.password && bad.fields?.displayName);
  assert.equal(quiet.calls.length, 0);

  const storage = memoryStorage();
  const { f, calls } = fakeFetch((c) => {
    if (c.url.endsWith('/auth/v1/signup')) return { body: tokenBody() };
    if (c.url.includes('/rest/v1/profiles')) return { body: [{ display_name: 'Ada', created_at: '2026-12-01T00:00:00Z' }] };
    return undefined;
  });
  const b = createSupabaseBackend({ url: URL_, publishableKey: KEY, fetch: f, storage });
  const s = await b.signUp({ email: 'Ada@example.com', password: 'a long password', displayName: ' Ada ' });
  assert.equal(s.user.displayName, 'Ada');
  assert.deepEqual(calls[0].body, { email: 'ada@example.com', password: 'a long password', data: { display_name: 'Ada' } });
});

test('signUp: email confirmation on is reported as information, not as an error to hide; an existing address is a conflict', async () => {
  let reply: Answer = { body: { id: UID, email: 'ada@example.com', identities: [{ id: 'x' }] } };
  const { f } = fakeFetch(() => reply);
  const storage = memoryStorage();
  const b = createSupabaseBackend({ url: URL_, publishableKey: KEY, fetch: f, storage });
  const input = { email: 'ada@example.com', password: 'a long password', displayName: 'Ada' };
  await rejects(b.signUp(input), 'confirm_email', /ada@example\.com/);
  assert.equal(storage.getItem(STORAGE_KEYS.auth), null, 'no session without confirmation');
  reply = { body: { id: UID, email: 'ada@example.com', identities: [] } };
  const e = await rejects(b.signUp(input), 'conflict');
  assert.ok(e.fields?.email);
  reply = { status: 422, body: { error_code: 'user_already_exists', msg: 'User already registered' } };
  await rejects(b.signUp(input), 'conflict');
  reply = { status: 422, body: { error_code: 'weak_password' } };
  const w = await rejects(b.signUp(input), 'invalid');
  assert.ok(w.fields?.password);
  reply = { status: 429, body: { error_code: 'over_email_send_rate_limit' } };
  await rejects(b.signUp(input), 'rate_limited');
});

test('signOut: clears the session even if the server cannot be reached', async () => {
  const t = signedIn((c) => (c.url.includes('/auth/v1/logout') ? { status: 500, body: {} } : undefined));
  const seen: Array<boolean> = [];
  t.backend.onSessionChange((s) => seen.push(!!s));
  await t.backend.signOut();
  assert.equal(t.storage.getItem(STORAGE_KEYS.auth), null);
  assert.deepEqual(seen, [false]);
  assert.equal(await t.backend.getSession(), null);
  assert.match(t.calls[0].url, /logout\?scope=local/);
  assert.equal(t.calls[0].headers.authorization, 'Bearer access-token-1');
  await rejects(t.backend.listAssistants(), 'unauthenticated');
});

test('an expiring token is refreshed once for concurrent calls and the new token is used', async () => {
  const t = signedIn(
    (c) => {
      if (c.url.includes('grant_type=refresh_token')) return { body: tokenBody(2) };
      if (c.url.includes('/rest/v1/assistants')) return { body: [] };
      if (c.url.includes('/rest/v1/conversations')) return { body: [] };
      return undefined;
    },
    { expiresInS: 10 },
  );
  await Promise.all([t.backend.listAssistants(), t.backend.listAssistants()]);
  assert.equal(t.calls.filter((c) => c.url.includes('grant_type=refresh_token')).length, 1);
  assert.deepEqual(t.calls.find((c) => c.url.includes('grant_type=refresh_token'))?.body, { refresh_token: 'refresh-token-1' });
  const data = t.calls.filter((c) => c.url.includes('/rest/v1/'));
  assert.ok(data.length >= 2 && data.every((c) => c.headers.authorization === 'Bearer access-token-2'));
  assert.match(String(t.storage.getItem(STORAGE_KEYS.auth)), /refresh-token-2/);
});

test('a revoked refresh token ends the session and tells listeners', async () => {
  const t = signedIn((c) => (c.url.includes('grant_type=refresh_token') ? { status: 400, body: { error_code: 'refresh_token_not_found' } } : undefined), { expiresInS: 5 });
  const seen: Array<boolean> = [];
  t.backend.onSessionChange((s) => seen.push(!!s));
  await rejects(t.backend.listAssistants(), 'unauthenticated');
  assert.deepEqual(seen, [false]);
  assert.equal(t.storage.getItem(STORAGE_KEYS.auth), null);
});

test('a network failure while refreshing keeps the session and reports the problem', async () => {
  const storage = memoryStorage();
  const clock = { t: Date.UTC(2026, 11, 14, 12, 0, 0) };
  storage.setItem(STORAGE_KEYS.auth, JSON.stringify({ accessToken: 'a-token-1', refreshToken: 'r-token-1', expiresAt: Math.floor(clock.t / 1000) + 5, user: { id: UID, email: 'ada@example.com', displayName: 'Ada', createdAt: '2026-12-01T00:00:00Z' } }));
  const down = (async () => {
    throw new TypeError('fetch failed');
  }) as unknown as typeof fetch;
  const b = createSupabaseBackend({ url: URL_, publishableKey: KEY, fetch: down, storage, now: () => clock.t });
  await rejects(b.listAssistants(), 'unexpected', /can’t reach Nexora/);
  assert.ok(storage.getItem(STORAGE_KEYS.auth), 'offline must not sign anyone out');
  assert.equal((await b.getSession())?.user.id, UID);
});

test('updateProfile writes the profile row and updates the session', async () => {
  const t = signedIn((c) => (c.url.includes('/rest/v1/profiles') && c.method === 'PATCH' ? { body: [{ display_name: 'Ada L' }] } : undefined));
  const u = await t.backend.updateProfile({ displayName: ' Ada L ' });
  assert.equal(u.displayName, 'Ada L');
  assert.match(t.calls[0].url, /profiles\?id=eq\.11111111/);
  assert.deepEqual(t.calls[0].body, { display_name: 'Ada L' });
  assert.equal((await t.backend.getSession())?.user.displayName, 'Ada L');
  const bad = await rejects(t.backend.updateProfile({ displayName: 'x' }), 'invalid');
  assert.ok(bad.fields?.displayName);
});

test('deleteAccount calls the server with the token, then signs out; a failure keeps the account and says so', async () => {
  let ok = true;
  const t = signedIn((c) => (c.url === '/api/account/delete' ? (ok ? { body: { deleted: true } } : { status: 503, body: { error: { code: 'unexpected', message: 'x' } } }) : undefined));
  await rejects(
    (async () => {
      ok = false;
      await t.backend.deleteAccount();
    })(),
    'unexpected',
    /Nothing was lost|Nothing was changed|x/,
  );
  assert.ok(t.storage.getItem(STORAGE_KEYS.auth), 'a failed deletion must not sign the person out');
  ok = true;
  await t.backend.deleteAccount();
  assert.equal(t.storage.getItem(STORAGE_KEYS.auth), null);
  const del = t.calls.filter((c) => c.url === '/api/account/delete');
  assert.equal(del[1].headers.authorization, 'Bearer access-token-1');
  assert.equal(del[1].method, 'POST');
});

test('deleteAccount when the server has no delete service says so instead of claiming success', async () => {
  const t = signedIn((c) => (c.url === '/api/account/delete' ? { status: 404, raw: '<html>not found</html>' } : undefined));
  await rejects(t.backend.deleteAccount(), 'unexpected', /isn’t available/);
  assert.ok(t.storage.getItem(STORAGE_KEYS.auth));
});

// ---- Nexorans -----------------------------------------------------------------------------------

test('createAssistant: validated first, owner id from the session, private by construction', async () => {
  const t = signedIn((c) => (c.method === 'POST' && c.url.endsWith('/rest/v1/assistants') ? { status: 201, body: [assistantRow()] } : undefined));
  await rejects(t.backend.createAssistant({ ...config(), name: '' }), 'invalid');
  assert.equal(t.calls.length, 0);
  const a = await t.backend.createAssistant(config());
  assert.equal(a.visibility, 'private');
  assert.equal(a.model.provider, 'default');
  const call = t.calls[0];
  const body = call.body as Record<string, unknown>;
  assert.equal(body.owner_id, UID);
  for (const forbidden of ['visibility', 'category', 'creator_name', 'published_at', 'is_sample', 'id']) {
    assert.ok(!(forbidden in body), `the client must not send ${forbidden}`);
  }
  assert.equal(call.headers.prefer, 'return=representation');
});

test('createAssistant: the database limit becomes a "limit" error with its own message', async () => {
  const t = signedIn(() => ({ status: 400, body: { code: 'NX001', message: 'You’ve reached the limit of 50 Nexorans. Delete one to make room.' } }));
  await rejects(t.backend.createAssistant(config()), 'limit', /limit of 50/);
});

test('someone else’s or a missing Nexoran behaves the same: not_found', async () => {
  const t = signedIn((c) => (c.method === 'GET' ? { body: [] } : { body: [] }));
  await rejects(t.backend.getAssistant(AID), 'not_found');
  await rejects(t.backend.updateAssistant(AID, config()), 'not_found');
  await rejects(t.backend.deleteAssistant(AID), 'not_found');
  await rejects(t.backend.getAssistant('not-a-uuid'), 'not_found');
  assert.ok(t.calls.every((c) => !c.url.includes('not-a-uuid')), 'a malformed id is rejected without a request');
});

test('listAssistants merges conversation counts and activity', async () => {
  const t = signedIn((c) => {
    if (c.url.includes('/rest/v1/assistants')) return { body: [assistantRow()] };
    if (c.url.includes('/rest/v1/conversations')) return { body: [{ assistant_id: AID, updated_at: '2026-12-05T00:00:00Z' }, { assistant_id: AID, updated_at: '2026-12-06T00:00:00Z' }] };
    return undefined;
  });
  const list = await t.backend.listAssistants();
  assert.equal(list[0].conversationCount, 2);
  assert.equal(list[0].lastMessageAt, '2026-12-06T00:00:00Z');
  assert.match(t.calls[0].url, /order=created_at\.desc/);
});

// ---- chat -----------------------------------------------------------------------------------------

const msgRow = (id: string, role: 'user' | 'assistant', content: string, at: string) => ({ id, conversation_id: CID, role, content, demo: false, created_at: at });
const convRow = { id: CID, assistant_id: AID, owner_id: UID, title: 'Hello', created_at: '2026-12-14T10:00:00Z', updated_at: '2026-12-14T10:01:00Z' };

test('sendMessage: the browser never writes messages; it asks the server, then reads the stored result', async () => {
  const t = signedIn((c) => {
    if (c.url === '/api/chat/send') return { body: { userMessageId: M1, assistantMessageId: M2, reply: 'Hi' } };
    if (c.url.includes('/rest/v1/messages')) return { body: [msgRow(M1, 'user', 'Hello', '2026-12-14T10:00:00Z'), msgRow(M2, 'assistant', 'Hi', '2026-12-14T10:01:00Z')] };
    if (c.url.includes('/rest/v1/conversations')) return { body: [convRow] };
    return undefined;
  });
  const r = await t.backend.sendMessage(CID, '  Hello  ');
  assert.equal(r.userMessage.content, 'Hello');
  assert.equal(r.assistantMessage.content, 'Hi');
  assert.equal(r.assistantMessage.demo, false);
  assert.equal(r.conversation.title, 'Hello');
  const post = t.calls[0];
  assert.equal(post.url, '/api/chat/send');
  assert.deepEqual(post.body, { conversationId: CID, message: 'Hello' });
  assert.equal(post.headers.authorization, 'Bearer access-token-1');
  assert.ok(!t.calls.some((c) => c.method !== 'GET' && c.url.includes('/rest/v1/messages')), 'no direct writes to messages');
  await rejects(t.backend.sendMessage(CID, '   '), 'invalid');
  await rejects(t.backend.sendMessage(CID, 'x'.repeat(4001)), 'invalid');
});

test('sendMessage errors: unconfigured model, provider failure, rate limit, timeouts and cancel are all honest', async () => {
  let a: Answer = { status: 503, body: { error: { code: 'provider', message: 'Real replies need a model provider…', providerCode: 'not_configured' } } };
  const t = signedIn((c) => (c.url === '/api/chat/send' ? a : undefined));
  let e = await rejects(t.backend.sendMessage(CID, 'hi'), 'provider', /model provider/);
  assert.equal(e.provider, 'not_configured');
  a = { status: 502, body: { error: { code: 'provider', message: 'The model provider is busy.', providerCode: 'rate_limited', userMessageId: M1 } } };
  e = await rejects(t.backend.sendMessage(CID, 'hi'), 'provider');
  assert.equal(e.provider, 'rate_limited');
  a = { status: 429, body: { error: { code: 'rate_limited', message: 'Try again in 7 seconds.', retryAfterSeconds: 7 } } };
  e = await rejects(t.backend.sendMessage(CID, 'hi'), 'rate_limited');
  assert.equal(e.retryAfterSeconds, 7);
  a = { status: 504, raw: 'An error occurred' };
  e = await rejects(t.backend.sendMessage(CID, 'hi'), 'provider');
  assert.equal(e.provider, 'timeout');
  a = { status: 404, raw: '<html>Not found</html>' };
  e = await rejects(t.backend.sendMessage(CID, 'hi'), 'provider');
  assert.equal(e.provider, 'unavailable');
  a = { status: 401, body: { error: { code: 'unauthenticated', message: 'Please sign in to continue.' } } };
  await rejects(t.backend.sendMessage(CID, 'hi'), 'unauthenticated');
});

test('sendMessage: cancelling reports "aborted" and a dead network is a provider-unavailable error', async () => {
  const storage = memoryStorage();
  const clock = { t: Date.UTC(2026, 11, 14, 12, 0, 0) };
  storage.setItem(STORAGE_KEYS.auth, JSON.stringify({ accessToken: 'a-token-1', refreshToken: 'r-token-1', expiresAt: Math.floor(clock.t / 1000) + 3600, user: { id: UID, email: 'ada@example.com', displayName: 'Ada', createdAt: '2026-12-01T00:00:00Z' } }));
  const slow = ((_u: string, init: RequestInit) =>
    new Promise((_res, rej) => {
      init.signal?.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError')));
    })) as unknown as typeof fetch;
  const b = createSupabaseBackend({ url: URL_, publishableKey: KEY, fetch: slow, storage, now: () => clock.t });
  const ctl = new AbortController();
  const p = b.sendMessage(CID, 'hi', { signal: ctl.signal });
  setTimeout(() => ctl.abort(), 5);
  const e = await rejects(p, 'provider');
  assert.equal(e.provider, 'aborted');
  const down = (async () => {
    throw new TypeError('fetch failed');
  }) as unknown as typeof fetch;
  const b2 = createSupabaseBackend({ url: URL_, publishableKey: KEY, fetch: down, storage, now: () => clock.t });
  const e2 = await rejects(b2.sendMessage(CID, 'hi'), 'provider');
  assert.equal(e2.provider, 'unavailable');
});

test('retryReply asks the server to answer the last message again', async () => {
  const t = signedIn((c) => {
    if (c.url === '/api/chat/retry') return { body: { userMessageId: null, assistantMessageId: M2, reply: 'Hi' } };
    if (c.url.includes('id=in.(')) return { body: [msgRow(M2, 'assistant', 'Hi', '2026-12-14T10:01:00Z')] };
    if (c.url.includes('role=eq.user')) return { body: [msgRow(M1, 'user', 'Hello', '2026-12-14T10:00:00Z')] };
    if (c.url.includes('/rest/v1/conversations')) return { body: [convRow] };
    return undefined;
  });
  const r = await t.backend.retryReply(CID);
  assert.equal(r.userMessage.id, M1);
  assert.equal(r.assistantMessage.id, M2);
  assert.deepEqual(t.calls[0].body, { conversationId: CID });
});

test('getChatTarget: own first, then a saved one (with availability), otherwise not_found', async () => {
  let own: unknown[] = [assistantRow()];
  let saved: unknown[] = [];
  let listing: unknown[] = [];
  const t = signedIn((c) => {
    if (c.url.includes('/rest/v1/assistants')) return { body: own };
    if (c.url.includes('/rest/v1/saves')) return { body: saved };
    if (c.url.includes('/rest/v1/public_listings')) return { body: listing };
    return undefined;
  });
  assert.equal((await t.backend.getChatTarget(AID)).kind, 'own');
  own = [];
  await rejects(t.backend.getChatTarget(AID), 'not_found');
  saved = [{ saved_at: '2026-12-03T00:00:00Z' }];
  listing = [listingRow()];
  let target = await t.backend.getChatTarget(AID);
  assert.ok(target.kind === 'saved' && target.available && target.listing?.name === 'Maths Guide');
  listing = [];
  target = await t.backend.getChatTarget(AID);
  assert.ok(target.kind === 'saved' && !target.available && target.listing === null);
  await rejects(t.backend.createConversation(AID), 'unavailable');
});

test('getMessages: a conversation that is not yours is not_found, not an empty thread', async () => {
  let conv: unknown[] = [];
  const t = signedIn((c) => (c.url.includes('/rest/v1/conversations') ? { body: conv } : { body: [] }));
  await rejects(t.backend.getMessages(CID), 'not_found');
  conv = [{ id: CID }];
  assert.deepEqual(await t.backend.getMessages(CID), []);
});

test('conversations: rename validates, delete reports a missing one', async () => {
  const t = signedIn((c) => (c.method === 'PATCH' ? { body: [{ ...convRow, title: 'New title' }] } : { body: [] }));
  assert.equal((await t.backend.renameConversation(CID, ' New title ')).title, 'New title');
  await rejects(t.backend.renameConversation(CID, '   '), 'invalid');
  await rejects(t.backend.deleteConversation(CID), 'not_found');
});

// ---- community ------------------------------------------------------------------------------------

test('public reads are anonymous, even for a signed-in person, and never use the person’s token', async () => {
  const t = signedIn((c) => (c.url.includes('/rest/v1/public_listings') ? { body: [listingRow(), listingRow({ id: CID, name: 'Poet', description: 'verse', category: 'Creative', expertise: ['poetry'], save_count: '0' })] } : undefined));
  const all = await t.backend.listListings();
  assert.equal(all.length, 2);
  assert.equal(all[1].saveCount, 0);
  assert.equal(t.calls[0].headers.authorization, undefined);
  assert.equal(t.calls[0].headers.apikey, KEY);
  assert.deepEqual((await t.backend.listListings({ search: 'POETRY' })).map((l) => l.name), ['Poet']);
  await t.backend.listListings({ category: 'Learning' });
  assert.match(t.calls[t.calls.length - 1].url, /category=eq\.Learning/);
  await t.backend.listListings({ category: "x'or'1" as never });
  assert.doesNotMatch(t.calls[t.calls.length - 1].url, /category=/, 'an unknown category is never put in the query');
  const l = await t.backend.getListing(AID);
  assert.equal(l.creatorName, 'Ada');
  assert.ok(!('instructions' in l) && !('ownerId' in l));
  await rejects(t.backend.getListing('nope'), 'not_found');
});

test('a signed-out visitor can browse; saving needs an account', async () => {
  const { f, calls } = fakeFetch((c) => (c.url.includes('/rest/v1/public_listings') ? { body: [listingRow()] } : undefined));
  const b = createSupabaseBackend({ url: URL_, publishableKey: KEY, fetch: f, storage: memoryStorage() });
  assert.equal((await b.listListings()).length, 1);
  await rejects(b.saveListing(AID), 'unauthenticated');
  await rejects(b.listSaved(), 'unauthenticated');
  assert.ok(calls.every((c) => c.headers.authorization === undefined));
});

test('publish: validated, goes through the database function, returns what the community sees', async () => {
  const t = signedIn((c) => {
    if (c.url.endsWith('/rpc/publish_assistant')) return { status: 204 };
    if (c.url.includes('/rest/v1/public_listings')) return { body: [listingRow()] };
    return undefined;
  });
  const bad = await rejects(t.backend.publish(AID, { category: 'Learning', creatorName: 'A', acknowledged: false as never }), 'invalid');
  assert.ok(bad.fields?.creatorName && bad.fields?.acknowledged);
  const l = await t.backend.publish(AID, { category: 'Learning', creatorName: ' Ada ', acknowledged: true });
  assert.equal(l.category, 'Learning');
  assert.deepEqual(t.calls[0].body, { p_assistant_id: AID, p_category: 'Learning', p_creator_name: 'Ada', p_acknowledged: true });
  assert.ok(!t.calls.some((c) => c.method === 'PATCH'), 'visibility is never written directly');
});

test('database error codes become the contract’s error codes, with the retry hint', async () => {
  const cases: Array<[string, string, string | undefined, string]> = [
    ['NX002', 'You’ve sent several reports in the last hour. Please try again later.', '3600', 'rate_limited'],
    ['NX004', 'We couldn’t find that Nexoran. It may no longer be shared.', undefined, 'not_found'],
    ['NX006', 'This is your own Nexoran, so there is nothing to save.', undefined, 'forbidden'],
    ['NX005', 'Choose a reason.', undefined, 'invalid'],
    ['NX007', 'Please sign in to continue.', undefined, 'unauthenticated'],
    ['NX003', 'It is no longer available.', undefined, 'unavailable'],
    ['42501', 'new row violates row-level security policy for table "x"', undefined, 'not_found'],
    ['XX000', 'internal: relation secret_table missing', undefined, 'unexpected'],
  ];
  for (const [code, message, hint, expected] of cases) {
    const t = signedIn(() => ({ status: 400, body: { code, message, hint } }));
    const e = await rejects(t.backend.saveListing(AID), expected);
    if (code === 'NX002') assert.equal(e.retryAfterSeconds, 3600);
    if (expected === 'unexpected' || code === '42501') assert.doesNotMatch(e.message, /secret_table|row-level/, 'raw database text must not reach people');
  }
});

test('listSaved joins saves with the public view; an unpublished one is unavailable', async () => {
  const t = signedIn((c) => {
    if (c.url.includes('/rest/v1/saves')) return { body: [{ assistant_id: AID, saved_at: '2026-12-03T00:00:00Z' }, { assistant_id: CID, saved_at: '2026-12-02T00:00:00Z' }] };
    if (c.url.includes('/rest/v1/public_listings')) return { body: [listingRow()] };
    return undefined;
  });
  const s = await t.backend.listSaved();
  assert.deepEqual(s.map((x) => x.available), [true, false]);
  assert.equal(s[1].listing, null);
});

test('reportListing validates and calls the database function; usage reads my_usage', async () => {
  const t = signedIn((c) => {
    if (c.url.endsWith('/rpc/report_listing')) return { status: 204 };
    if (c.url.endsWith('/rpc/my_usage')) return { body: [{ assistants: 2, max_assistants: 50, messages_24h: 4, characters_24h: '120' }] };
    return undefined;
  });
  await rejects(t.backend.reportListing(AID, { reason: 'nope' as never }), 'invalid');
  await t.backend.reportListing(AID, { reason: 'spam', details: ' junk ' });
  assert.deepEqual(t.calls[0].body, { p_assistant_id: AID, p_reason: 'spam', p_details: 'junk' });
  assert.deepEqual(await t.backend.getUsage(), { assistants: 2, maxAssistants: 50, messages24h: 4, characters24h: 120 });
});

test('requests only go to the Supabase project and this site’s own /api', async () => {
  const t = signedIn((c) => {
    if (c.url.includes('/rest/v1/public_listings')) return { body: [listingRow()] };
    if (c.url.includes('/rest/v1/')) return { body: [assistantRow()] };
    return { body: {} };
  });
  await t.backend.listAssistants();
  await t.backend.listListings();
  await t.backend.getAssistant(AID);
  for (const c of t.calls) assert.ok(c.url.startsWith(URL_ + '/') || c.url.startsWith('/api/'), c.url);
});

test('probeServerProvider: configured, not configured, and unknown', async () => {
  const mk = (a: Answer) => fakeFetch(() => a).f;
  assert.equal(await probeServerProvider({ fetch: mk({ body: { ok: true, provider: { configured: true, kind: 'live' } } }) }), 'live');
  assert.equal(await probeServerProvider({ fetch: mk({ body: { ok: true, provider: { configured: false } } }) }), 'unconfigured');
  assert.equal(await probeServerProvider({ fetch: mk({ status: 404, raw: 'nope' }) }), 'live');
  const down = (async () => {
    throw new TypeError('x');
  }) as unknown as typeof fetch;
  assert.equal(await probeServerProvider({ fetch: down }), 'live');
});
