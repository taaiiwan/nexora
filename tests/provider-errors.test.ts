import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { createLiveProvider, providerFlavour } from '../server/providers.ts';
import { createHandler } from '../server/handler.ts';
import type { Database } from '../server/database.ts';
import type { LiveProviderConfig } from '../server/config.ts';
import { ProviderError } from '../src/lib/provider.ts';
import type { ChatRequest } from '../src/lib/provider.ts';

const KEY = 'sk-or-v1-SECRET-provider-key-424242';
const CONV = 'c1000000-0000-4000-8000-000000000001';
const USER = 'a1111111-1111-4111-8111-111111111111';

const openRouter: LiveProviderConfig = {
  kind: 'openai-compatible',
  apiKey: KEY,
  model: 'some/model',
  baseUrl: 'https://openrouter.ai/api/v1',
  timeoutMs: 5_000,
  maxTokens: 256,
};

const req = (): ChatRequest => ({ system: 'S', history: [], message: 'hello' });
const reply = (status: number, body: unknown): Response => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });

async function failure(status: number, body: unknown): Promise<ProviderError> {
  const p = createLiveProvider(openRouter, async () => reply(status, body));
  try {
    await p.complete(req());
  } catch (e) {
    assert.ok(e instanceof ProviderError, 'always a ProviderError');
    return e;
  }
  assert.fail(`HTTP ${status} should have failed`);
}

test('402 (out of credits) is "paused on our side", not "no usable answer", and keeps the existing code', async () => {
  const e = await failure(402, { error: { code: 402, message: `This key ${KEY} has insufficient credits` } });
  assert.equal(e.code, 'unavailable', 'the contract is unchanged: still an existing code');
  assert.equal(e.upstreamStatus, 402);
  assert.match(e.message, /paused on our side/i);
  assert.ok(!/credit|key|402|openrouter/i.test(e.message), 'nothing about billing or the provider reaches a person');
  assert.ok(!e.message.includes(KEY));
});

test('401 (key not accepted) gets the same operator-problem message', async () => {
  const e = await failure(401, { error: { message: 'invalid api key' } });
  assert.equal(e.code, 'unavailable');
  assert.equal(e.upstreamStatus, 401);
  assert.match(e.message, /paused on our side/i);
});

test('403 without moderation details is an operator problem (permission, guardrail), not the person\'s message', async () => {
  for (const body of [{ error: { code: 403, message: 'Forbidden' } }, { error: { metadata: {} } }, '<html>blocked</html>', '', { error: { metadata: { provider_name: 'x' } } }]) {
    const e = await failure(403, body);
    assert.equal(e.code, 'unavailable');
    assert.equal(e.upstreamStatus, 403);
    assert.match(e.message, /paused on our side/i);
  }
});

test('403 with moderation details tells the person to reword, and never repeats what was flagged', async () => {
  const flagged = 'my secret flagged sentence';
  for (const meta of [{ reasons: ['harassment'], flagged_input: flagged, provider_name: 'P', model_slug: 'm' }, { reasons: ['x'] }, { flagged_input: flagged }]) {
    const e = await failure(403, { error: { code: 403, message: `Input was flagged: ${flagged}`, metadata: meta } });
    assert.equal(e.code, 'bad_response', 'a retry-able, person-side code');
    assert.equal(e.upstreamStatus, 403);
    assert.match(e.message, /rewording/i);
    assert.ok(!e.message.includes(flagged) && !e.message.includes('harassment'));
  }
});

test('only the first 8 kB of a 403 body is considered, and a huge or broken body cannot break the mapping', async () => {
  const huge = JSON.stringify({ error: { metadata: { reasons: ['x'] }, pad: 'a'.repeat(20_000) } });
  const e = await failure(403, huge);
  assert.equal(e.code, 'unavailable', 'a cut-off body cannot be read as moderation, so it is treated as an operator problem');
  const broken = await failure(403, '{"error":{"metadata":{"reasons":[');
  assert.equal(broken.code, 'unavailable');
});

test('the other statuses keep their previous messages and codes', async () => {
  const table: [number, string, RegExp][] = [
    [429, 'rate_limited', /busy/i],
    [408, 'timeout', /too long/i],
    [504, 'timeout', /too long/i],
    [500, 'unavailable', /can’t be reached/i],
    [502, 'unavailable', /can’t be reached/i],
    [503, 'unavailable', /can’t be reached/i],
    [400, 'bad_response', /usable answer/i],
    [422, 'bad_response', /usable answer/i],
  ];
  for (const [status, code, text] of table) {
    const e = await failure(status, { error: { message: KEY } });
    assert.equal(e.code, code, `HTTP ${status}`);
    assert.match(e.message, text, `HTTP ${status}`);
    assert.equal(e.upstreamStatus, status);
    assert.ok(!e.message.includes(KEY));
  }
});

test('errors that did not come from a provider answer carry no upstream status', async () => {
  const net = createLiveProvider(openRouter, async () => {
    throw new TypeError('connect ECONNREFUSED');
  });
  await assert.rejects(net.complete(req()), (e: ProviderError) => e.code === 'unavailable' && e.upstreamStatus === undefined);
});

test('the server log says why a reply failed (status only), and never carries text or keys', async () => {
  const lines: Record<string, unknown>[] = [];
  const db: Database = {
    verifyUser: async () => USER,
    rpc: async <T>(name: string): Promise<T> => {
      if (name === 'server_store_user_message') return 'msg-1' as T;
      if (name === 'server_chat_context') return { config: {}, history: [], message: 'hello' } as T;
      return 'x' as T;
    },
    deleteUser: async () => undefined,
  };
  const provider = createLiveProvider(openRouter, async () => reply(402, { error: { message: `no credits for ${KEY}` } }));
  const handle = createHandler({ config: { allowedOrigin: null }, db, provider, log: (l) => lines.push(l) });
  const res = await handle({ method: 'POST', path: '/api/chat/send', headers: { authorization: 'Bearer header.payload.signature-0123456789' }, body: { conversationId: CONV, message: 'hello' } });
  assert.equal(res.status, 502);
  const err = (res.body as { error: { code: string; providerCode: string; message: string } }).error;
  assert.deepEqual([err.code, err.providerCode], ['provider', 'unavailable']);
  assert.match(err.message, /paused on our side/i);
  const logged = lines.find((l) => l.event === 'provider_error');
  assert.deepEqual(logged, { event: 'provider_error', providerCode: 'unavailable', upstreamStatus: 402 });
  assert.ok(!JSON.stringify(lines).includes(KEY), 'no key in the log');
  assert.ok(!JSON.stringify(res.body).includes('402'), 'the status is not sent to the browser');
});

// ---------------------------------------------------------------------------
// Provider-specific 403 handling, bounded bodies and the per-call wait limit
// ---------------------------------------------------------------------------

const moderation = { error: { code: 403, message: 'flagged', metadata: { reasons: ['harassment'], flagged_input: 'some text', provider_name: 'P' } } };
const withBase = (kind: LiveProviderConfig['kind'], baseUrl: string): LiveProviderConfig => ({ ...openRouter, kind, baseUrl });

async function failureWith(cfg: LiveProviderConfig, status: number, body: unknown): Promise<ProviderError> {
  const p = createLiveProvider(cfg, async () => reply(status, body));
  try {
    await p.complete(req());
  } catch (e) {
    assert.ok(e instanceof ProviderError);
    return e;
  }
  assert.fail('should have failed');
}

test('flavour comes from the configuration only: Anthropic by kind, OpenRouter by exact host, everything else generic', () => {
  const cases: [LiveProviderConfig['kind'], string, string][] = [
    ['anthropic', 'https://api.anthropic.com', 'anthropic'],
    ['anthropic', 'https://openrouter.ai/api/v1', 'anthropic'],
    ['openai-compatible', 'https://openrouter.ai/api/v1', 'openrouter'],
    ['openai-compatible', 'https://OpenRouter.AI/api/v1', 'openrouter'],
    ['openai-compatible', 'https://openrouter.ai:443/api/v1', 'openrouter'],
    ['openai-compatible', 'https://eu.openrouter.ai/api/v1', 'openrouter'],
    ['openai-compatible', 'https://openrouter.ai.evil.com/v1', 'generic'],
    ['openai-compatible', 'https://notopenrouter.ai/v1', 'generic'],
    ['openai-compatible', 'https://evil.com/openrouter.ai/v1', 'generic'],
    ['openai-compatible', 'https://llm.example.com/v1', 'generic'],
    ['openai-compatible', 'http://localhost:11434/v1', 'generic'],
    ['openai-compatible', 'not a url', 'generic'],
  ];
  for (const [kind, url, want] of cases) assert.equal(providerFlavour({ kind, baseUrl: url }), want, `${kind} ${url}`);
});

test('a 403 from Anthropic, or from any non-OpenRouter server, is never read as moderation, even with look-alike metadata', async () => {
  for (const cfg of [withBase('anthropic', 'https://api.anthropic.com'), withBase('openai-compatible', 'https://llm.example.com/v1'), withBase('openai-compatible', 'https://openrouter.ai.evil.com/v1')]) {
    const e = await failureWith(cfg, 403, moderation);
    assert.equal(e.code, 'unavailable', cfg.baseUrl);
    assert.match(e.message, /paused on our side/i, cfg.baseUrl);
  }
  const a = await failureWith(withBase('anthropic', 'https://api.anthropic.com'), 403, { type: 'error', error: { type: 'permission_error', message: 'nope' } });
  assert.equal(a.code, 'unavailable');
});

test('an OpenRouter 403 with moderation metadata tells the person to reword; without it, it is paused', async () => {
  assert.equal((await failureWith(openRouter, 403, moderation)).code, 'bad_response');
  for (const body of [{ error: { metadata: {} } }, { error: { metadata: { provider_name: 'x' } } }, { error: { metadata: { reasons: 'x' } } }, { error: {} }, '', 'not json']) {
    assert.equal((await failureWith(openRouter, 403, body)).code, 'unavailable', JSON.stringify(body));
  }
});

test('empty moderation markers on an OpenRouter 403 are not moderation: paused, not "reword"', async () => {
  const empties: unknown[] = [
    { error: { metadata: { reasons: [] } } },
    { error: { metadata: { flagged_input: '' } } },
    { error: { metadata: { flagged_input: '   ' } } },
    { error: { metadata: { reasons: [], flagged_input: '' } } },
    { error: { metadata: { reasons: [''] } } },
    { error: { metadata: { reasons: ['', '  '] } } },
    { error: { metadata: { reasons: [null, 3, {}] } } },
    { error: { metadata: { reasons: [], provider_name: 'P' } } },
  ];
  for (const body of empties) {
    const e = await failureWith(openRouter, 403, body);
    assert.equal(e.code, 'unavailable', JSON.stringify(body));
    assert.match(e.message, /paused on our side/i, JSON.stringify(body));
  }
});

test('valid OpenRouter moderation is still recognised, whichever marker carries it', async () => {
  for (const body of [
    moderation,
    { error: { metadata: { reasons: ['harassment'] } } },
    { error: { metadata: { reasons: ['', 'violence'] } } },
    { error: { metadata: { flagged_input: 'some text' } } },
    { error: { metadata: { reasons: [], flagged_input: 'some text' } } },
  ]) {
    const e = await failureWith(openRouter, 403, body);
    assert.equal(e.code, 'bad_response', JSON.stringify(body));
    assert.match(e.message, /rewording/i);
  }
});

test('flow: empty moderation markers through the handler read as "paused on our side", with no flagged text logged', async () => {
  const { res, err, lines } = await chatThroughHandler(openRouter, 403, { error: { code: 403, metadata: { reasons: [], flagged_input: '' } } });
  assert.equal(res.status, 502);
  assert.deepEqual([err.code, err.providerCode], ['provider', 'unavailable']);
  assert.match(err.message, /paused on our side/i);
  assert.deepEqual(lines.find((l) => l.event === 'provider_error'), { event: 'provider_error', providerCode: 'unavailable', upstreamStatus: 403 });
});

test('a 300 MB error body does not stall or exhaust the server: the provider answers from the status and the first 8 kB', async () => {
  const srv = http.createServer(async (_req, res) => {
    res.writeHead(402);
    const buf = Buffer.alloc(65_536, 97);
    for (let i = 0; i < 4800 && !res.destroyed; i++) if (!res.write(buf)) await new Promise((r) => res.once('drain', r).once('close', r));
    res.end();
  });
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  try {
    const cfg = withBase('openai-compatible', `http://127.0.0.1:${(srv.address() as AddressInfo).port}/v1`);
    const t0 = Date.now();
    await assert.rejects(createLiveProvider(cfg).complete(req()), (e: ProviderError) => e.code === 'unavailable' && e.upstreamStatus === 402);
    assert.ok(Date.now() - t0 < 3000, 'answered without reading the body to the end');
  } finally {
    srv.closeAllConnections();
    await new Promise<void>((r) => srv.close(() => r()));
  }
});

test('maxWaitMs shortens the wait below the configured limit, and never lengthens it', async () => {
  const stalled: typeof fetch = (_u, init) => new Promise((_, reject) => init!.signal!.addEventListener('abort', () => reject(new Error('aborted'))));
  const t0 = Date.now();
  await assert.rejects(createLiveProvider({ ...openRouter, timeoutMs: 5_000 }, stalled).complete({ ...req(), maxWaitMs: 60 }), (e: ProviderError) => e.code === 'timeout');
  assert.ok(Date.now() - t0 < 1500, 'gave up after about 60 ms, not 5 s');
  const t1 = Date.now();
  await assert.rejects(createLiveProvider({ ...openRouter, timeoutMs: 60 }, stalled).complete({ ...req(), maxWaitMs: 60_000 }), (e: ProviderError) => e.code === 'timeout');
  assert.ok(Date.now() - t1 < 1500, 'the configured 60 ms still applies');
});

test('no time left (maxWaitMs <= 0) fails as a timeout without calling the provider', async () => {
  let called = 0;
  const p = createLiveProvider(openRouter, async () => (called++, reply(200, {})));
  for (const maxWaitMs of [0, -5]) await assert.rejects(p.complete({ ...req(), maxWaitMs }), (e: ProviderError) => e.code === 'timeout');
  assert.equal(called, 0);
});

// Whole flow: browser request -> handler -> live provider (fake network) -> response and log.
async function chatThroughHandler(cfg: LiveProviderConfig, status: number, body: unknown) {
  const lines: Record<string, unknown>[] = [];
  const db: Database = {
    verifyUser: async () => USER,
    rpc: async <T>(name: string): Promise<T> => (name === 'server_chat_context' ? ({ config: {}, history: [], message: 'hello' } as T) : ('m-1' as T)),
    deleteUser: async () => undefined,
  };
  const handle = createHandler({ config: { allowedOrigin: null }, db, provider: createLiveProvider(cfg, async () => reply(status, body)), log: (l) => lines.push(l) });
  const res = await handle({ method: 'POST', path: '/api/chat/send', headers: { authorization: 'Bearer header.payload.signature-0123456789' }, body: { conversationId: CONV, message: 'hello' } });
  return { res, lines, err: (res.body as { error: { code: string; providerCode: string; message: string; userMessageId?: string } }).error };
}

test('flow: a moderated OpenRouter message reaches the browser as "reword", keeps the stored message id, and the log has no flagged text', async () => {
  const { res, lines, err } = await chatThroughHandler(openRouter, 403, moderation);
  assert.equal(res.status, 502);
  assert.deepEqual([err.code, err.providerCode], ['provider', 'bad_response']);
  assert.match(err.message, /rewording/i);
  assert.equal(err.userMessageId, 'm-1');
  assert.deepEqual(lines.find((l) => l.event === 'provider_error'), { event: 'provider_error', providerCode: 'bad_response', upstreamStatus: 403 });
  assert.ok(!JSON.stringify([res.body, lines]).match(/some text|harassment/));
});

test('flow: an OpenRouter 403 without moderation details, and an Anthropic 403 with it, both read as "paused on our side"', async () => {
  for (const [cfg, body] of [[openRouter, { error: { code: 403, message: 'Forbidden' } }], [withBase('anthropic', 'https://api.anthropic.com'), moderation]] as const) {
    const { res, err, lines } = await chatThroughHandler(cfg, 403, body);
    assert.equal(res.status, 502);
    assert.deepEqual([err.code, err.providerCode], ['provider', 'unavailable']);
    assert.match(err.message, /paused on our side/i);
    assert.deepEqual(lines.find((l) => l.event === 'provider_error'), { event: 'provider_error', providerCode: 'unavailable', upstreamStatus: 403 });
  }
});
