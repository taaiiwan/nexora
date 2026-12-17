import test from 'node:test';
import assert from 'node:assert/strict';
import { createLiveProvider } from '../server/providers.ts';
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
