import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createHandler } from '../server/handler.ts';
import type { HttpRequest, HttpResponse } from '../server/handler.ts';
import { ServerError } from '../server/database.ts';
import type { CallOptions, Database } from '../server/database.ts';
import { DB_CALL_TIMEOUT_MS, MIN_MODEL_WAIT_MS, PLATFORM_MAX_DURATION_SECONDS, PLATFORM_SLACK_MS, POST_MODEL_DB_CALLS, REQUEST_BUDGET_MS, createBudget } from '../server/budget.ts';
import { BODY_READ_TIMEOUT_MS } from '../server/vercel.ts';
import { ProviderError } from '../src/lib/provider.ts';
import type { ChatProvider, ChatRequest } from '../src/lib/provider.ts';
import { DEFAULT_CHAT_TIMEOUT_MS } from '../src/lib/supabase/backend.ts';

const require = createRequire(import.meta.url);
const { MAX_DURATION_SECONDS } = require('../scripts/build-vercel.cjs') as { MAX_DURATION_SECONDS: number };

const USER = 'a1111111-1111-4111-8111-111111111111';
const CONV = 'c1000000-0000-4000-8000-000000000001';
const AUTH = { authorization: 'Bearer header.payload.signature-0123456789' };

interface Step {
  what: string;
  /** The limit the handler passed for this call (undefined: none). */
  granted: number | undefined;
  /** Clock reading when the call started. */
  at: number;
}

interface Script {
  /** How long each database call "takes". Infinity: it only ends when its time limit does. */
  db?: number | Record<string, number>;
  /** How long the model "takes". Infinity: it only ends when its time limit does. */
  model?: number;
  /** The model's own configured limit (the app's AI_TIMEOUT_MS ceiling is 120 s). */
  modelLimit?: number;
  budgetMs?: number | null;
}

/** The real handler over fakes that obey the limits they are given, on a clock that only the fakes advance. */
function rig(script: Script = {}) {
  let t = 1_000_000;
  const steps: Step[] = [];
  /** Records the call, advances the clock by what it used, and says whether it finished before its limit. */
  const spend = (what: string, wants: number, granted: number | undefined, ownLimit: number): boolean => {
    steps.push({ what, granted, at: t });
    const limit = Math.min(ownLimit, granted ?? Infinity);
    t += Math.min(wants, limit);
    return wants < limit;
  };
  const dbTime = (name: string): number => (typeof script.db === 'number' ? script.db : script.db?.[name] ?? 100);

  const db: Database = {
    verifyUser: async (_tok: string, o?: CallOptions) => {
      if (!spend('verifyUser', dbTime('verifyUser'), o?.timeoutMs, DB_CALL_TIMEOUT_MS)) throw new ServerError(503, 'unexpected', 'db down');
      return USER;
    },
    rpc: async <T>(name: string, _a: Record<string, unknown>, o?: CallOptions): Promise<T> => {
      if (!spend(`rpc:${name}`, dbTime(name), o?.timeoutMs, DB_CALL_TIMEOUT_MS)) throw new ServerError(503, 'unexpected', 'db down');
      return (name === 'server_chat_context' ? { config: {}, history: [], message: 'hello' } : name === 'server_store_user_message' ? 'm-user' : 'm-bot') as T;
    },
    deleteUser: async (_id: string, o?: CallOptions) => {
      if (!spend('deleteUser', dbTime('deleteUser'), o?.timeoutMs, DB_CALL_TIMEOUT_MS)) throw new ServerError(503, 'unexpected', 'db down');
    },
  };
  const provider: ChatProvider = {
    id: 'fake',
    label: 'fake',
    kind: 'live',
    complete: async (r: ChatRequest) => {
      if (!spend('model', script.model ?? 1000, r.maxWaitMs, script.modelLimit ?? 120_000)) throw new ProviderError('timeout', 'The model took too long to answer. Try again.');
      return { text: 'ok' };
    },
  };
  const handle = createHandler({ config: { allowedOrigin: null }, db, provider, now: () => t, ...(script.budgetMs === null ? {} : { budgetMs: script.budgetMs ?? REQUEST_BUDGET_MS }) });
  const start = t;
  const call = (path: string, extra: Partial<HttpRequest> = {}): Promise<HttpResponse> =>
    handle({ method: 'POST', path, headers: AUTH, body: path === '/api/chat/send' ? { conversationId: CONV, message: 'hi' } : { conversationId: CONV }, ...extra });
  return { call, steps, elapsed: () => t - start, start };
}

const names = (steps: Step[]): string[] => steps.map((s) => s.what);
const errOf = (r: HttpResponse) => (r.body as { error: { code: string; providerCode?: string; userMessageId?: string; message: string } }).error;

test('constants: the budget leaves the stated slack below the packaged limit, and the packaged limit is within Hobby\'s', () => {
  assert.equal(PLATFORM_MAX_DURATION_SECONDS, MAX_DURATION_SECONDS, 'budget.ts and build-vercel.cjs agree');
  assert.equal(REQUEST_BUDGET_MS + PLATFORM_SLACK_MS, MAX_DURATION_SECONDS * 1000);
  assert.ok(MAX_DURATION_SECONDS <= 300);
  assert.ok(DEFAULT_CHAT_TIMEOUT_MS > REQUEST_BUDGET_MS, 'the browser waits longer than the server may take, so the server always answers first');
  assert.ok(BODY_READ_TIMEOUT_MS < REQUEST_BUDGET_MS);
});

test('createBudget counts from the start of the request and never goes below zero', () => {
  let t = 100;
  const b = createBudget(1000, () => t, 100);
  assert.equal(b.remaining(), 1000);
  t = 400;
  assert.equal(b.remaining(), 700);
  t = 5000;
  assert.equal(b.remaining(), 0);
  assert.equal(createBudget(1000, () => 600, 100).remaining(), 500, 'an earlier start (time spent before the handler) counts');
});

test('chat/send: even when every call uses all the time it is given, the total stays inside the budget and the reply keeps its reserve', async () => {
  // Database calls take just under their limit; the model only stops when it is told to.
  const r = rig({ db: DB_CALL_TIMEOUT_MS - 1, model: Infinity });
  const res = await r.call('/api/chat/send');
  assert.equal(res.status, 504);
  assert.deepEqual([errOf(res).code, errOf(res).providerCode], ['provider', 'timeout']);
  assert.equal(errOf(res).userMessageId, 'm-user');
  assert.deepEqual(names(r.steps), ['verifyUser', 'rpc:server_store_user_message', 'rpc:server_chat_context', 'model']);
  const model = r.steps[3];
  assert.ok(model.granted! <= REQUEST_BUDGET_MS - 3 * (DB_CALL_TIMEOUT_MS - 1) - POST_MODEL_DB_CALLS * DB_CALL_TIMEOUT_MS, 'the model was told to leave room for recording the reply');
  assert.ok(r.elapsed() <= REQUEST_BUDGET_MS, `${r.elapsed()} ms`);
});

test('chat/send: a model that answers at the very last allowed moment still gets its reply recorded within the budget', async () => {
  const r = rig({ db: DB_CALL_TIMEOUT_MS - 1, model: 119_000, modelLimit: 1e9 }); // a misconfigured model limit, far above the ceiling
  const res = await r.call('/api/chat/send');
  assert.equal(res.status, 200);
  assert.deepEqual(names(r.steps), ['verifyUser', 'rpc:server_store_user_message', 'rpc:server_chat_context', 'model', 'rpc:server_record_reply']);
  assert.equal(r.steps[4].granted, DB_CALL_TIMEOUT_MS, 'the reply recording still has its full 15 s');
  assert.ok(r.elapsed() <= REQUEST_BUDGET_MS);
});

test('chat/send: with the model wait at its configured ceiling and the slowest allowed database, the total is still within the budget', async () => {
  const r = rig({ db: DB_CALL_TIMEOUT_MS - 1, model: 120_000 - 1, modelLimit: 120_000 });
  const res = await r.call('/api/chat/send');
  assert.equal(res.status, 200);
  assert.ok(r.elapsed() <= REQUEST_BUDGET_MS, `${r.elapsed()} ms of ${REQUEST_BUDGET_MS}`);
  assert.ok(r.elapsed() + PLATFORM_SLACK_MS <= MAX_DURATION_SECONDS * 1000);
});

test('chat/retry: one fewer database call before the model, the same guarantees', async () => {
  const r = rig({ db: DB_CALL_TIMEOUT_MS - 1, model: 100_000 });
  const res = await r.call('/api/chat/retry');
  assert.equal(res.status, 200);
  assert.deepEqual(names(r.steps), ['verifyUser', 'rpc:server_chat_context', 'model', 'rpc:server_record_reply']);
  assert.ok(r.elapsed() <= REQUEST_BUDGET_MS);
});

test('the reserve is the number of database calls that really follow the model (guards a new stage added after it)', async () => {
  for (const path of ['/api/chat/send', '/api/chat/retry']) {
    const r = rig();
    await r.call(path);
    const afterModel = names(r.steps).slice(names(r.steps).indexOf('model') + 1);
    assert.equal(afterModel.length, POST_MODEL_DB_CALLS, `${path}: ${afterModel.join(', ')}`);
  }
});

test('if the database eats the budget, the model is not started at all and the person is told it timed out (message kept)', async () => {
  const r = rig({ budgetMs: 60_000, db: DB_CALL_TIMEOUT_MS - 1 }); // 3 slow calls leave ~15 s: not enough for the model plus the reserve
  const res = await r.call('/api/chat/send');
  assert.equal(res.status, 504);
  assert.deepEqual([errOf(res).code, errOf(res).providerCode, errOf(res).userMessageId], ['provider', 'timeout', 'm-user']);
  assert.ok(!names(r.steps).includes('model'), 'no paid call was made');
  assert.ok(!names(r.steps).includes('rpc:server_record_reply'));
});

test('the model is started only when it has at least the minimum wait on top of the reserve', async () => {
  const tight = 3 * 100 + POST_MODEL_DB_CALLS * DB_CALL_TIMEOUT_MS + MIN_MODEL_WAIT_MS;
  const a = rig({ budgetMs: tight - 1 });
  assert.equal((await a.call('/api/chat/send')).status, 504);
  assert.ok(!names(a.steps).includes('model'));
  const b = rig({ budgetMs: tight });
  assert.equal((await b.call('/api/chat/send')).status, 200);
  assert.equal(b.steps.find((s) => s.what === 'model')!.granted, MIN_MODEL_WAIT_MS);
});

test('time spent before the handler (reading the request) counts: a request that is already old gets less', async () => {
  const r = rig();
  const res = await r.call('/api/chat/send', { startedAt: r.start - (REQUEST_BUDGET_MS - 10_000) }); // 170 s already gone
  assert.equal(res.status, 504);
  assert.equal(r.steps[0].granted, 10_000, 'the first call gets only what was left');
  assert.ok(!names(r.steps).includes('model'));
});

test('a request whose budget is already spent stops before calling the database at all', async () => {
  const r = rig();
  const res = await r.call('/api/chat/send', { startedAt: r.start - REQUEST_BUDGET_MS });
  assert.equal(res.status, 504);
  assert.equal(errOf(res).code, 'unavailable');
  assert.match(errOf(res).message, /taking longer than expected/i);
  assert.deepEqual(r.steps, [], 'no call was started');
});

test('account/delete: both calls are limited by what is left, and the request cannot overrun', async () => {
  const r = rig({ budgetMs: 20_000, db: Infinity });
  const res = await r.call('/api/account/delete');
  assert.equal(res.status, 503, 'the first call timed out at its limit');
  assert.deepEqual(r.steps.map((s) => s.granted), [DB_CALL_TIMEOUT_MS]);
  const ok = rig({ budgetMs: 20_000, db: { verifyUser: 14_000, deleteUser: Infinity } });
  await ok.call('/api/account/delete');
  assert.deepEqual(ok.steps.map((s) => s.granted), [DB_CALL_TIMEOUT_MS, 6_000], 'the second call got only the remainder');
  assert.ok(ok.elapsed() <= 20_000);
});

test('a database call that hits its limit ends the request with the same message as before, not a hang', async () => {
  const r = rig({ db: { rpc: 0, verifyUser: Infinity } });
  const res = await r.call('/api/chat/send');
  assert.equal(res.status, 503);
  assert.equal(r.elapsed(), DB_CALL_TIMEOUT_MS);
});

test('without a budget (the local server) nothing changes: calls get no extra limit', async () => {
  const r = rig({ budgetMs: null });
  const res = await r.call('/api/chat/send');
  assert.equal(res.status, 200);
  assert.ok(r.steps.every((s) => s.granted === undefined), 'no per-call limit is passed');
});

test('the Vercel adapter passes the budget to the handler and the start time with each request (wiring guard)', () => {
  const src = readFileSync(new URL('../server/vercel.ts', import.meta.url), 'utf8');
  assert.match(src, /budgetMs:\s*REQUEST_BUDGET_MS/);
  assert.match(src, /startedAt\s*=\s*Date\.now\(\)/);
  assert.match(src, /signal:\s*controller\.signal,\s*startedAt/);
});
