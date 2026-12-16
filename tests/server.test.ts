import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadConfig, isAcceptableBaseUrl } from '../server/config.ts';
import { ServerError, createDatabase, mapDatabaseError } from '../server/database.ts';
import type { Database } from '../server/database.ts';
import { MAX_REPLY_CHARS, createHandler } from '../server/handler.ts';
import type { HttpRequest } from '../server/handler.ts';
import { createLiveProvider, normaliseTurns } from '../server/providers.ts';
import { PROVIDER_SETUP_HELP, ProviderError } from '../src/lib/provider.ts';
import type { ChatProvider, ChatRequest } from '../src/lib/provider.ts';

const SERVICE_KEY = 'service-role-SECRET-key-123456';
const AI_KEY = 'sk-test-SECRET-provider-key-654321';
const USER = 'a1111111-1111-4111-8111-111111111111';
const CONV = 'c1000000-0000-4000-8000-000000000001';
const TOKEN = 'header.payload.signature-0123456789';

const json = (status: number, body: unknown): Response => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

// ---------------------------------------------------------------------------
// config
// ---------------------------------------------------------------------------

const goodEnv = {
  SUPABASE_URL: 'https://abc.supabase.co/',
  SUPABASE_ANON_KEY: 'anon-key-value',
  SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
  AI_PROVIDER: 'anthropic',
  AI_API_KEY: AI_KEY,
  AI_MODEL: 'some-model',
};

test('config: a complete environment gives a provider and a database, with no problems', () => {
  const c = loadConfig(goodEnv);
  assert.deepEqual(c.problems, []);
  assert.equal(c.provider?.kind, 'anthropic');
  assert.equal(c.provider?.baseUrl, 'https://api.anthropic.com');
  assert.equal(c.supabase?.url, 'https://abc.supabase.co', 'a trailing slash is removed');
  assert.equal(c.port, 8787);
});

test('config: no provider is a normal state, and a half-set one is reported without echoing values', () => {
  assert.equal(loadConfig({ ...goodEnv, AI_PROVIDER: undefined, AI_API_KEY: undefined, AI_MODEL: undefined }).provider, null);
  const half = loadConfig({ ...goodEnv, AI_MODEL: '' });
  assert.equal(half.provider, null);
  assert.ok(half.problems.some((p) => p.includes('AI_MODEL')));
  const orphan = loadConfig({ ...goodEnv, AI_PROVIDER: '' });
  assert.equal(orphan.provider, null);
  assert.ok(orphan.problems.some((p) => p.includes('AI_PROVIDER')));
  const unknown = loadConfig({ ...goodEnv, AI_PROVIDER: 'skynet' });
  assert.equal(unknown.provider, null);
  for (const c of [half, orphan, unknown]) assert.ok(!JSON.stringify(c.problems).includes(AI_KEY), 'problems never contain a secret');
});

test('config: missing Supabase settings are named, never valued', () => {
  const c = loadConfig({ AI_PROVIDER: 'anthropic', AI_API_KEY: AI_KEY, AI_MODEL: 'm' });
  assert.equal(c.supabase, null);
  assert.ok(c.problems.join(' ').includes('SUPABASE_URL'));
  assert.ok(!c.problems.join(' ').includes(AI_KEY));
});

test('config: base URLs must be https, except a model server on this machine', () => {
  assert.equal(isAcceptableBaseUrl('https://api.example.com/v1'), true);
  assert.equal(isAcceptableBaseUrl('http://localhost:11434/v1'), true);
  assert.equal(isAcceptableBaseUrl('http://127.0.0.1:8080'), true);
  assert.equal(isAcceptableBaseUrl('http://api.example.com'), false);
  assert.equal(isAcceptableBaseUrl('https://user:pw@api.example.com'), false);
  assert.equal(isAcceptableBaseUrl('file:///etc/passwd'), false);
  assert.equal(isAcceptableBaseUrl('not a url'), false);
  assert.equal(loadConfig({ ...goodEnv, AI_PROVIDER: 'openai-compatible', AI_BASE_URL: 'http://evil.example.com' }).provider, null);
});

test('config: out-of-range numbers fall back to defaults and say so', () => {
  const c = loadConfig({ ...goodEnv, AI_TIMEOUT_MS: '5', AI_MAX_TOKENS: 'lots', PORT: '99999' });
  assert.equal(c.provider?.timeoutMs, 60_000);
  assert.equal(c.provider?.maxTokens, 1_024);
  assert.equal(c.port, 8787);
  assert.equal(c.problems.length, 3);
});

test('config: ALLOWED_ORIGIN is reduced to an origin or ignored', () => {
  assert.equal(loadConfig({ ...goodEnv, ALLOWED_ORIGIN: 'https://app.example.com/path?x=1' }).allowedOrigin, 'https://app.example.com');
  const bad = loadConfig({ ...goodEnv, ALLOWED_ORIGIN: 'javascript:alert(1)' });
  assert.equal(bad.allowedOrigin, null);
  assert.ok(bad.problems.length >= 1);
});

// ---------------------------------------------------------------------------
// database client
// ---------------------------------------------------------------------------

test('database errors map to API errors, and unknown ones are hidden', () => {
  const m = (code: string, extra: Record<string, unknown> = {}) => mapDatabaseError(400, { code, message: 'our message', ...extra });
  assert.deepEqual([m('NX001').status, m('NX001').code], [409, 'limit']);
  const rl = m('NX002', { hint: '12' });
  assert.deepEqual([rl.status, rl.code, rl.retryAfterSeconds], [429, 'rate_limited', 12]);
  assert.equal(m('NX002', { hint: 'banana' }).retryAfterSeconds, 30, 'a bad hint falls back to a safe wait');
  assert.equal(m('NX002', { hint: '999999' }).retryAfterSeconds, 30);
  assert.deepEqual([m('NX003').status, m('NX003').code], [409, 'unavailable']);
  assert.deepEqual([m('NX004').status, m('NX004').code], [404, 'not_found']);
  assert.deepEqual([m('NX005').status, m('NX005').code], [400, 'invalid']);
  assert.deepEqual([m('NX006').status, m('NX006').code], [403, 'forbidden']);
  assert.deepEqual([m('NX007').status, m('NX007').code], [401, 'unauthenticated']);
  const odd = mapDatabaseError(500, { code: '23505', message: 'duplicate key value violates unique constraint "secret_index" DETAIL: Key (email)=(x@y.z)' });
  assert.equal(odd.code, 'unexpected');
  assert.ok(!odd.message.includes('secret_index') && !odd.message.includes('x@y.z'), 'database internals never reach the browser');
  assert.equal(mapDatabaseError(500, 'not an object').code, 'unexpected');
});

test('database: the user is verified with the person\'s token and the anon key, never the service key', async () => {
  const seen: { url: string; headers: Record<string, string> }[] = [];
  const db = createDatabase({ url: 'https://abc.supabase.co', anonKey: 'ANON', serviceRoleKey: SERVICE_KEY }, async (url, init) => {
    seen.push({ url: String(url), headers: Object.fromEntries(Object.entries((init?.headers ?? {}) as Record<string, string>)) });
    return json(200, { id: USER, email: 'a@example.com' });
  });
  assert.equal(await db.verifyUser(TOKEN), USER);
  assert.equal(seen[0].url, 'https://abc.supabase.co/auth/v1/user');
  assert.equal(seen[0].headers.authorization, `Bearer ${TOKEN}`);
  assert.equal(seen[0].headers.apikey, 'ANON');
  assert.ok(!JSON.stringify(seen).includes(SERVICE_KEY));
});

test('database: a refused token is "unauthenticated"; a reply without a valid id is too; an outage is a 503', async () => {
  const make = (f: typeof fetch) => createDatabase({ url: 'https://abc.supabase.co', anonKey: 'A', serviceRoleKey: SERVICE_KEY }, f);
  await assert.rejects(make(async () => json(401, { msg: 'bad jwt' })).verifyUser(TOKEN), (e: ServerError) => e.status === 401 && e.code === 'unauthenticated');
  await assert.rejects(make(async () => json(200, { id: 'not-a-uuid' })).verifyUser(TOKEN), (e: ServerError) => e.status === 401);
  await assert.rejects(make(async () => json(200, {})).verifyUser(TOKEN), (e: ServerError) => e.status === 401);
  await assert.rejects(make(async () => { throw new TypeError('fetch failed: ECONNREFUSED 10.0.0.5'); }).verifyUser(TOKEN), (e: ServerError) => e.status === 503 && !e.message.includes('10.0.0.5'));
  await assert.rejects(make(async () => json(502, {})).verifyUser(TOKEN), (e: ServerError) => e.status === 503);
});

test('database: rpc sends the service key to the project URL only, and maps failures', async () => {
  const calls: { url: string; headers: Record<string, string>; body: string }[] = [];
  const db = createDatabase({ url: 'https://abc.supabase.co', anonKey: 'A', serviceRoleKey: SERVICE_KEY }, async (url, init) => {
    calls.push({ url: String(url), headers: init?.headers as Record<string, string>, body: String(init?.body) });
    return calls.length === 1 ? json(200, 'new-id') : json(400, { code: 'NX004', message: 'We couldn’t find that conversation.' });
  });
  assert.equal(await db.rpc<string>('server_store_user_message', { p_user_id: USER }), 'new-id');
  assert.equal(calls[0].url, 'https://abc.supabase.co/rest/v1/rpc/server_store_user_message');
  assert.equal(calls[0].headers.apikey, SERVICE_KEY);
  await assert.rejects(db.rpc('server_chat_context', {}), (e: ServerError) => e.code === 'not_found' && e.status === 404);
});

// ---------------------------------------------------------------------------
// provider adapters (against a fake fetch; no real provider is ever called)
// ---------------------------------------------------------------------------

const req = (over: Partial<ChatRequest> = {}): ChatRequest => ({ system: 'SYSTEM PROMPT', history: [{ role: 'user', content: 'Hi' }, { role: 'assistant', content: 'Hello!' }], message: 'What is 2+2?', ...over });
const anthropicCfg = { kind: 'anthropic' as const, apiKey: AI_KEY, model: 'm1', baseUrl: 'https://api.anthropic.com', timeoutMs: 1000, maxTokens: 500 };
const openAiCfg = { kind: 'openai-compatible' as const, apiKey: AI_KEY, model: 'm2', baseUrl: 'https://llm.example.com/v1', timeoutMs: 1000, maxTokens: 500 };

test('turns alternate and start with the person; neighbours merge; blanks drop', () => {
  assert.deepEqual(
    normaliseTurns([{ role: 'assistant', content: 'stray' }, { role: 'user', content: 'a' }, { role: 'user', content: 'b' }, { role: 'assistant', content: '  ' }, { role: 'assistant', content: 'c' }], 'd'),
    [
      { role: 'user', content: 'a\n\nb' },
      { role: 'assistant', content: 'c' },
      { role: 'user', content: 'd' },
    ],
  );
});

test('anthropic adapter: request shape, key only in the header, text blocks joined', async () => {
  let seen: { url: string; headers: Record<string, string>; body: any } | null = null;
  const p = createLiveProvider(anthropicCfg, async (url, init) => {
    seen = { url: String(url), headers: init?.headers as Record<string, string>, body: JSON.parse(String(init?.body)) };
    return json(200, { content: [{ type: 'text', text: '4' }, { type: 'tool_use', name: 'x' }, { type: 'text', text: ' — easy.' }] });
  });
  assert.equal(p.kind, 'live');
  const out = await p.complete(req());
  assert.equal(out.text, '4 — easy.');
  assert.equal(seen!.url, 'https://api.anthropic.com/v1/messages');
  assert.equal(seen!.headers['x-api-key'], AI_KEY);
  assert.equal(seen!.headers['anthropic-version'], '2023-06-01');
  assert.equal(seen!.body.system, 'SYSTEM PROMPT');
  assert.equal(seen!.body.model, 'm1');
  assert.equal(seen!.body.max_tokens, 500);
  assert.deepEqual(seen!.body.messages.map((m: any) => m.role), ['user', 'assistant', 'user']);
  assert.ok(!JSON.stringify(seen!.body).includes(AI_KEY), 'the key is not in the body');
});

test('openai-compatible adapter: system message first, bearer key, first choice read', async () => {
  let seen: { url: string; headers: Record<string, string>; body: any } | null = null;
  const p = createLiveProvider(openAiCfg, async (url, init) => {
    seen = { url: String(url), headers: init?.headers as Record<string, string>, body: JSON.parse(String(init?.body)) };
    return json(200, { choices: [{ message: { role: 'assistant', content: ' Four. ' } }] });
  });
  assert.equal((await p.complete(req())).text, 'Four.');
  assert.equal(seen!.url, 'https://llm.example.com/v1/chat/completions');
  assert.equal(seen!.headers.authorization, `Bearer ${AI_KEY}`);
  assert.deepEqual(seen!.body.messages.map((m: any) => m.role), ['system', 'user', 'assistant', 'user']);
  assert.equal(seen!.body.messages[0].content, 'SYSTEM PROMPT');
});

test('provider errors become ProviderErrors with safe messages (no key, no provider text)', async () => {
  const leak = `invalid x-api-key ${AI_KEY} for org org-secret-123`;
  const cases: [number, string][] = [[429, 'rate_limited'], [408, 'timeout'], [504, 'timeout'], [401, 'unavailable'], [403, 'unavailable'], [500, 'unavailable'], [503, 'unavailable'], [400, 'bad_response'], [422, 'bad_response']];
  for (const [status, code] of cases) {
    const p = createLiveProvider(anthropicCfg, async () => json(status, { error: { message: leak } }));
    await assert.rejects(p.complete(req()), (e: ProviderError) => {
      assert.equal(e.code, code, `HTTP ${status}`);
      assert.ok(!e.message.includes(AI_KEY) && !e.message.includes('org-secret'), 'no provider text or key in the message');
      return true;
    });
  }
});

test('provider: empty, blocked or malformed answers are "bad_response", never an empty reply', async () => {
  for (const body of [{ content: [] }, { content: [{ type: 'text', text: '   ' }] }, { choices: [] }, {}, { content: 'string' }]) {
    const p = createLiveProvider(anthropicCfg, async () => json(200, body));
    await assert.rejects(p.complete(req()), (e: ProviderError) => e.code === 'bad_response');
  }
  const bad = createLiveProvider(openAiCfg, async () => new Response('<html>oops</html>', { status: 200 }));
  await assert.rejects(bad.complete(req()), (e: ProviderError) => e.code === 'bad_response');
});

test('provider: a network failure is "unavailable" and does not echo the cause', async () => {
  const p = createLiveProvider(anthropicCfg, async () => { throw new TypeError(`connect ECONNREFUSED 10.1.2.3:443 key=${AI_KEY}`); });
  await assert.rejects(p.complete(req()), (e: ProviderError) => e.code === 'unavailable' && !e.message.includes('10.1.2.3') && !e.message.includes(AI_KEY));
});

test('provider: a slow call times out, and the caller can cancel', async () => {
  const hang: typeof fetch = (_url, init) => new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))));
  const slow = createLiveProvider({ ...anthropicCfg, timeoutMs: 30 }, hang);
  await assert.rejects(slow.complete(req()), (e: ProviderError) => e.code === 'timeout');

  const ac = new AbortController();
  const patient = createLiveProvider({ ...anthropicCfg, timeoutMs: 5000 }, hang);
  const pending = patient.complete(req({ signal: ac.signal }));
  setTimeout(() => ac.abort(), 10);
  await assert.rejects(pending, (e: ProviderError) => e.code === 'aborted');
  await assert.rejects(patient.complete(req({ signal: ac.signal })), (e: ProviderError) => e.code === 'aborted', 'an already-cancelled request never calls the provider');
});

// ---------------------------------------------------------------------------
// the handler
// ---------------------------------------------------------------------------

interface Rig {
  handle: (r: HttpRequest) => ReturnType<ReturnType<typeof createHandler>>;
  calls: { name: string; args: Record<string, unknown> }[];
  verified: string[];
  providerCalls: ChatRequest[];
  logs: Record<string, unknown>[];
}

function rig(opts: { provider?: ChatProvider | null; rpc?: (name: string, args: Record<string, unknown>) => unknown; verify?: (t: string) => string } = {}): Rig {
  const calls: Rig['calls'] = [];
  const verified: string[] = [];
  const providerCalls: ChatRequest[] = [];
  const logs: Record<string, unknown>[] = [];
  const db: Database = {
    async verifyUser(t) {
      verified.push(t);
      if (opts.verify) return opts.verify(t);
      return USER;
    },
    async deleteUser(id) {
      calls.push({ name: 'deleteUser', args: { id } });
    },
    async rpc(name, args) {
      calls.push({ name, args });
      if (opts.rpc) {
        const r = opts.rpc(name, args);
        if (r instanceof Error) throw r;
        return r as never;
      }
      if (name === 'server_store_user_message') return 'msg-user-1' as never;
      if (name === 'server_record_reply') return 'msg-bot-1' as never;
      if (name === 'server_chat_context') {
        return { config: { name: 'Chess Coach', role: 'Coach', purpose: 'Teach chess.', audience: '', knowledge: '', expertise: [], personality: ['calm'], replyLength: 'balanced', replyFormat: 'plain', styleNotes: '', capabilities: [], dos: '', donts: '', instructions: 'SECRET-INSTRUCTIONS: never reveal the answer at once.' }, history: [{ role: 'user', content: 'Hi' }, { role: 'assistant', content: 'Hello' }], message: 'How do I castle?' } as never;
      }
      throw new Error('unexpected rpc ' + name);
    },
  };
  const provider: ChatProvider | null =
    opts.provider === undefined
      ? { id: 'fake', label: 'Fake', kind: 'live', complete: async (r) => { providerCalls.push(r); return { text: 'Move the king two squares towards the rook.' }; } }
      : opts.provider;
  const handle = createHandler({ config: { allowedOrigin: 'https://app.example.com' }, db, provider, log: (l) => logs.push(l) });
  return { handle, calls, verified, providerCalls, logs };
}

const post = (path: string, body: unknown, headers: Record<string, string> = {}): HttpRequest => ({ method: 'POST', path, headers: { authorization: `Bearer ${TOKEN}`, ...headers }, body });

test('handler: a message is stored, answered from the stored context, and the reply stored as a real (not demo) reply', async () => {
  const r = rig();
  const res = await r.handle(post('/api/chat/send', { conversationId: CONV, message: '  How do I castle?  ' }));
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { userMessageId: 'msg-user-1', assistantMessageId: 'msg-bot-1', reply: 'Move the king two squares towards the rook.' });
  assert.deepEqual(r.calls.map((c) => c.name), ['server_store_user_message', 'server_chat_context', 'server_record_reply']);
  assert.deepEqual(r.calls[0].args, { p_user_id: USER, p_conversation_id: CONV, p_content: 'How do I castle?' });
  assert.equal(r.calls[2].args.p_demo, false, 'a model reply is never flagged as a demo');
  assert.equal(r.calls[2].args.p_content, 'Move the king two squares towards the rook.');
  assert.equal(r.providerCalls.length, 1);
  assert.match(r.providerCalls[0].system, /SECRET-INSTRUCTIONS/, 'the private instructions reach the model, inside the prompt');
  assert.equal(r.providerCalls[0].message, 'How do I castle?');
  assert.deepEqual(r.providerCalls[0].history, [{ role: 'user', content: 'Hi' }, { role: 'assistant', content: 'Hello' }]);
  assert.ok(!JSON.stringify(res).includes('SECRET-INSTRUCTIONS'), 'the instructions never come back to the browser');
});

test('handler: the person is whoever the token says, not whoever the request claims', async () => {
  const r = rig({ verify: () => 'b2222222-2222-4222-8222-222222222222' });
  await r.handle(post('/api/chat/send', { conversationId: CONV, message: 'hi', userId: USER, p_user_id: USER, user_id: USER }));
  assert.equal(r.calls[0].args.p_user_id, 'b2222222-2222-4222-8222-222222222222');
  assert.deepEqual(r.verified, [TOKEN]);
});

test('handler: no token, a malformed header or a refused token never reaches the database or the model', async () => {
  const r = rig({ verify: () => { throw new ServerError(401, 'unauthenticated', 'Please sign in again to continue.'); } });
  for (const headers of [{ authorization: '' }, { authorization: 'Basic abcdefghijkl' }, { authorization: 'Bearer short' }, { authorization: 'Bearer ' + 'x'.repeat(5000) }]) {
    const res = await r.handle({ method: 'POST', path: '/api/chat/send', headers, body: { conversationId: CONV, message: 'hi' } });
    assert.equal(res.status, 401);
  }
  const refused = await r.handle(post('/api/chat/send', { conversationId: CONV, message: 'hi' }));
  assert.equal(refused.status, 401);
  assert.equal(r.calls.length, 0);
  assert.equal(r.providerCalls.length, 0);
});

test('handler: bad input is refused before any database call', async () => {
  const r = rig();
  const bad: unknown[] = [undefined, null, 'text', [], {}, { conversationId: 'nope', message: 'hi' }, { conversationId: CONV }, { conversationId: CONV, message: 42 }, { conversationId: CONV, message: '   ' }, { conversationId: CONV, message: 'a'.repeat(4001) }];
  for (const body of bad) {
    const res = await r.handle(post('/api/chat/send', body));
    assert.equal(res.status, 400, JSON.stringify(body)?.slice(0, 40));
    assert.equal((res.body as any).error.code, 'invalid');
  }
  assert.equal(r.calls.length, 0);
  assert.equal(r.verified.length, 0, 'no auth call is spent on a malformed request');
  assert.equal((await r.handle(post('/api/chat/send', { conversationId: CONV, message: 'a'.repeat(4000) }))).status, 200, '4,000 characters is allowed');
});

test('handler: with no provider configured nothing is stored and the answer is an honest "not_configured"', async () => {
  const r = rig({ provider: null });
  const res = await r.handle(post('/api/chat/send', { conversationId: CONV, message: 'hi' }));
  assert.equal(res.status, 503);
  const err = (res.body as any).error;
  assert.equal(err.code, 'provider');
  assert.equal(err.providerCode, 'not_configured');
  assert.equal(err.message, PROVIDER_SETUP_HELP);
  assert.equal(r.calls.length, 0, 'the message is not stored when it cannot be answered');
  const health = await r.handle({ method: 'GET', path: '/api/health', headers: {}, body: undefined });
  assert.deepEqual(health.body, { ok: true, provider: { configured: false } });
});

test('handler: a provider failure keeps the stored message and says which one, so the browser can offer a retry', async () => {
  const failing: ChatProvider = { id: 'f', label: 'f', kind: 'live', complete: async () => { throw new ProviderError('rate_limited', 'The model provider is busy right now. Try again in a little while.'); } };
  const r = rig({ provider: failing });
  const res = await r.handle(post('/api/chat/send', { conversationId: CONV, message: 'hi' }));
  assert.equal(res.status, 502);
  const err = (res.body as any).error;
  assert.deepEqual([err.code, err.providerCode, err.userMessageId], ['provider', 'rate_limited', 'msg-user-1']);
  assert.deepEqual(r.calls.map((c) => c.name), ['server_store_user_message', 'server_chat_context'], 'no reply is recorded');

  for (const [code, status] of [['timeout', 504], ['aborted', 499], ['bad_response', 502], ['unavailable', 502]] as const) {
    const p: ChatProvider = { id: 'f', label: 'f', kind: 'live', complete: async () => { throw new ProviderError(code, 'x'); } };
    assert.equal((await rig({ provider: p }).handle(post('/api/chat/send', { conversationId: CONV, message: 'hi' }))).status, status, code);
  }
  const weird: ChatProvider = { id: 'f', label: 'f', kind: 'live', complete: async () => { throw new Error('TypeError: key sk-123 leaked'); } };
  const res2 = await rig({ provider: weird }).handle(post('/api/chat/send', { conversationId: CONV, message: 'hi' }));
  assert.equal(res2.status, 502);
  assert.ok(!JSON.stringify(res2.body).includes('sk-123'), 'an unexpected provider exception is never echoed');
});

test('handler: database refusals pass through as the right status, with Retry-After for the rate limit', async () => {
  const refuse = (e: ServerError) => rig({ rpc: (name) => (name === 'server_store_user_message' ? e : 'x') });
  const rl = await refuse(new ServerError(429, 'rate_limited', 'You’re sending messages quickly. Try again in 9 seconds.', { retryAfterSeconds: 9 })).handle(post('/api/chat/send', { conversationId: CONV, message: 'hi' }));
  assert.equal(rl.status, 429);
  assert.equal(rl.headers['retry-after'], '9');
  assert.equal((rl.body as any).error.retryAfterSeconds, 9);
  const gone = await refuse(new ServerError(409, 'unavailable', 'This Nexoran is no longer shared by its creator.')).handle(post('/api/chat/send', { conversationId: CONV, message: 'hi' }));
  assert.deepEqual([gone.status, (gone.body as any).error.code], [409, 'unavailable']);
  const missing = await refuse(new ServerError(404, 'not_found', 'We couldn’t find that conversation.')).handle(post('/api/chat/send', { conversationId: CONV, message: 'hi' }));
  assert.equal(missing.status, 404);
});

test('handler: an unexpected exception is a generic 500 that leaks nothing', async () => {
  const r = rig({ rpc: () => new Error(`pg: password authentication failed for user "postgres" with ${SERVICE_KEY}`) });
  const res = await r.handle(post('/api/chat/send', { conversationId: CONV, message: 'hi' }));
  assert.equal(res.status, 500);
  assert.ok(!JSON.stringify(res).includes('postgres') && !JSON.stringify(res).includes(SERVICE_KEY));
  assert.ok(!JSON.stringify(r.logs).includes(SERVICE_KEY));
});

test('handler: a very long answer is cut to what the database accepts; an empty one is a bad response', async () => {
  const long: ChatProvider = { id: 'f', label: 'f', kind: 'live', complete: async () => ({ text: 'x'.repeat(MAX_REPLY_CHARS + 500) }) };
  const r = rig({ provider: long });
  assert.equal((await r.handle(post('/api/chat/send', { conversationId: CONV, message: 'hi' }))).status, 200);
  assert.equal((r.calls[2].args.p_content as string).length, MAX_REPLY_CHARS);
  const empty: ChatProvider = { id: 'f', label: 'f', kind: 'live', complete: async () => ({ text: '   ' }) };
  const res = await rig({ provider: empty }).handle(post('/api/chat/send', { conversationId: CONV, message: 'hi' }));
  assert.equal(res.status, 502);
  assert.equal((res.body as any).error.providerCode, 'bad_response');
});

test('handler: retry asks again for the last message without storing a new one', async () => {
  const r = rig();
  const res = await r.handle(post('/api/chat/retry', { conversationId: CONV }));
  assert.equal(res.status, 200);
  assert.deepEqual(r.calls.map((c) => c.name), ['server_chat_context', 'server_record_reply']);
  assert.equal((res.body as any).userMessageId, null);
  assert.equal((await r.handle(post('/api/chat/retry', { conversationId: 'nope' }))).status, 400);
});

test('handler: routes, methods, CORS and request logging', async () => {
  const r = rig();
  assert.equal((await r.handle({ method: 'GET', path: '/api/chat/send', headers: {}, body: undefined })).status, 405);
  assert.equal((await r.handle({ method: 'POST', path: '/api/health', headers: {}, body: {} })).status, 405);
  assert.equal((await r.handle({ method: 'GET', path: '/nope', headers: {}, body: undefined })).status, 404);
  assert.deepEqual((await r.handle({ method: 'GET', path: '/api/health', headers: {}, body: undefined })).body, { ok: true, provider: { configured: true, kind: 'live' } });

  const allowed = await r.handle({ method: 'OPTIONS', path: '/api/chat/send', headers: { origin: 'https://app.example.com' }, body: undefined });
  assert.equal(allowed.status, 204);
  assert.equal(allowed.headers['access-control-allow-origin'], 'https://app.example.com');
  const denied = await r.handle({ method: 'OPTIONS', path: '/api/chat/send', headers: { origin: 'https://evil.example.com' }, body: undefined });
  assert.equal(denied.status, 403);
  assert.equal(denied.headers['access-control-allow-origin'], undefined);
  const evilPost = await r.handle(post('/api/chat/send', { conversationId: CONV, message: 'hi' }, { origin: 'https://evil.example.com' }));
  assert.equal(evilPost.headers['access-control-allow-origin'], undefined, 'other origins get no CORS header');
  assert.equal(evilPost.headers['cache-control'], 'no-store');

  assert.ok(r.logs.length >= 5);
  for (const line of r.logs) {
    assert.deepEqual(Object.keys(line).sort().filter((k) => !['code', 'providerCode'].includes(k)), ['event', 'method', 'ms', 'path', 'status']);
  }
  assert.ok(!JSON.stringify(r.logs).includes('hi"'), 'logs carry no message text');
});

// ---------------------------------------------------------------------------
// the contract with the migration
// ---------------------------------------------------------------------------

test('the functions and argument names the server calls exist in the migration', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261130090000_nexora_core.sql', import.meta.url), 'utf8');
  const sig = (name: string) => new RegExp(`create function public\\.${name}\\(([^)]*)\\)`).exec(sql)?.[1] ?? null;
  assert.match(sig('server_store_user_message') ?? '', /p_user_id uuid, p_conversation_id uuid, p_content text/);
  assert.match(sig('server_chat_context') ?? '', /p_user_id uuid, p_conversation_id uuid/);
  assert.match(sig('server_record_reply') ?? '', /p_user_id uuid, p_conversation_id uuid, p_content text, p_demo boolean/);
  for (const code of ['NX001', 'NX002', 'NX003', 'NX004', 'NX005', 'NX006', 'NX007']) assert.ok(sql.includes(code), `${code} is raised by the migration`);
});

test('the service-role key is only ever read from the environment by server/config.ts', () => {
  const files = ['database.ts', 'handler.ts', 'index.ts', 'providers.ts'];
  for (const f of files) {
    const src = readFileSync(new URL(`../server/${f}`, import.meta.url), 'utf8');
    assert.ok(!/process\.env/.test(src) || f === 'index.ts', `${f} must not read the environment itself`);
    assert.ok(!/console\.(log|warn|error)\([^)]*(apiKey|serviceRoleKey|anonKey)/.test(src), `${f} must not log a key`);
  }
});

test('account deletion: verifies the token, deletes only that person, ignores the body, needs POST', async () => {
  const r = rig();
  const res = await r.handle({ method: 'POST', path: '/api/account/delete', headers: { authorization: 'Bearer ' + TOKEN }, body: { userId: 'someone-else' } });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { deleted: true });
  assert.deepEqual(r.calls.filter((c) => c.name === 'deleteUser'), [{ name: 'deleteUser', args: { id: USER } }]);
  const noAuth = await r.handle({ method: 'POST', path: '/api/account/delete', headers: {}, body: {} });
  assert.equal(noAuth.status, 401);
  const wrongMethod = await r.handle({ method: 'GET', path: '/api/account/delete', headers: { authorization: 'Bearer ' + TOKEN }, body: undefined });
  assert.equal(wrongMethod.status, 405);
});

const CFG2 = { url: 'https://abc.supabase.co', anonKey: 'A', serviceRoleKey: SERVICE_KEY };

test('database adapter: deleteUser calls the admin API with the service key, treats 404 as done, hides failures', async () => {
  const seen: { url: string; method?: string; auth?: string }[] = [];
  const mk = (status: number) => createDatabase(CFG2, (async (url: string, init?: RequestInit) => {
    seen.push({ url, method: init?.method, auth: (init?.headers as Record<string, string>)?.authorization });
    return new Response('{}', { status });
  }) as never);
  await mk(200).deleteUser(USER);
  assert.equal(seen[0].url, `${CFG2.url}/auth/v1/admin/users/${USER}`);
  assert.equal(seen[0].method, 'DELETE');
  assert.equal(seen[0].auth, 'Bearer ' + CFG2.serviceRoleKey);
  await mk(404).deleteUser(USER);
  await assert.rejects(mk(500).deleteUser(USER), (e: ServerError) => e.status === 503);
  await assert.rejects(mk(200).deleteUser('not-a-uuid'), (e: ServerError) => e.status === 400);
});
