import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { IncomingMessage, Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { startServer } from '../server/index.ts';

/**
 * The real HTTP layer, end to end, against local stand-ins for Supabase and the model provider.
 * No real provider or database is contacted.
 */

const USER = 'a1111111-1111-4111-8111-111111111111';
const CONV = 'c1000000-0000-4000-8000-000000000001';
const TOKEN = 'header.payload.signature-0123456789';
const SERVICE = 'service-role-SECRET-key-123456';
const AI_KEY = 'sk-test-SECRET-provider-key-654321';

const body = (req: IncomingMessage): Promise<string> =>
  new Promise((resolve) => {
    let s = '';
    req.on('data', (c) => (s += c));
    req.on('end', () => resolve(s));
  });

function listen(server: Server): Promise<number> {
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port)));
}

test('the HTTP server: auth, JSON handling, limits, the full send path and clean shutdown of secrets', async (t) => {
  const seen: { url: string; headers: IncomingMessage['headers']; body: string }[] = [];
  let modelMode: 'ok' | 'down' = 'ok';
  const upstream = createServer(async (req, res) => {
    const text = await body(req);
    seen.push({ url: req.url ?? '', headers: req.headers, body: text });
    const send = (status: number, payload: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(payload));
    };
    if (req.url === '/auth/v1/user') return req.headers.authorization === `Bearer ${TOKEN}` ? send(200, { id: USER }) : send(401, { msg: 'bad jwt' });
    if (req.url === '/rest/v1/rpc/server_store_user_message') return send(200, 'msg-user-1');
    if (req.url === '/rest/v1/rpc/server_chat_context')
      return send(200, { config: { name: 'Chess Coach', role: 'Coach', purpose: 'Teach.', audience: '', knowledge: '', expertise: [], personality: ['calm'], replyLength: 'balanced', replyFormat: 'plain', styleNotes: '', capabilities: [], dos: '', donts: '', instructions: 'Be a coach.' }, history: [], message: 'How do I castle?' });
    if (req.url === '/rest/v1/rpc/server_record_reply') return send(200, 'msg-bot-1');
    if (req.url === '/v1/messages') return modelMode === 'ok' ? send(200, { content: [{ type: 'text', text: 'King two squares.' }] }) : send(503, { error: { message: `down ${AI_KEY}` } });
    return send(404, {});
  });
  const upstreamPort = await listen(upstream);
  const base = `http://127.0.0.1:${upstreamPort}`;

  // Find a free port for the server under test.
  const probe = createServer();
  const port = await listen(probe);
  await new Promise((r) => probe.close(r));

  const logs: string[] = [];
  const realLog = console.log;
  console.log = (...a: unknown[]) => void logs.push(a.join(' '));
  const server = startServer({ PORT: String(port), SUPABASE_URL: base, SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: SERVICE, AI_PROVIDER: 'anthropic', AI_API_KEY: AI_KEY, AI_MODEL: 'm', AI_BASE_URL: base });
  await new Promise((r) => (server.listening ? r(undefined) : server.once('listening', r)));
  t.after(() => {
    console.log = realLog;
    server.close();
    upstream.close();
  });

  const call = (path: string, init: RequestInit = {}) => fetch(`http://127.0.0.1:${port}${path}`, init);
  const send = (payload: unknown, headers: Record<string, string> = {}) =>
    call('/api/chat/send', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${TOKEN}`, ...headers }, body: typeof payload === 'string' ? payload : JSON.stringify(payload) });

  const health = await call('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
  assert.deepEqual(await health.json(), { ok: true, provider: { configured: true, kind: 'live' } });

  assert.equal((await call('/api/chat/send', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, 401, 'no token');
  assert.equal((await send({ conversationId: CONV, message: 'hi' }, { authorization: 'Bearer wrong-token-0000000' })).status, 401, 'a wrong token is refused by the auth service');
  assert.equal((await send('{not json')).status, 400, 'invalid JSON');
  assert.equal((await call('/api/chat/send', { method: 'POST', headers: { 'content-type': 'text/plain', authorization: `Bearer ${TOKEN}` }, body: 'hi' })).status, 415, 'wrong content type');
  assert.equal((await send({ conversationId: CONV, message: 'x'.repeat(20_000) })).status, 413, 'an oversized body is refused');
  assert.equal((await call('/nope')).status, 404);

  const ok = await send({ conversationId: CONV, message: 'How do I castle?' });
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { userMessageId: 'msg-user-1', assistantMessageId: 'msg-bot-1', reply: 'King two squares.' });

  const toDb = seen.filter((s) => s.url.startsWith('/rest/v1/rpc/'));
  assert.ok(toDb.length >= 3);
  for (const s of toDb) assert.equal(s.headers.apikey, SERVICE, 'the database is called with the service key');
  const toModel = seen.find((s) => s.url === '/v1/messages');
  assert.equal(toModel?.headers['x-api-key'], AI_KEY);
  assert.ok(!seen.filter((s) => s.url === '/auth/v1/user').some((s) => JSON.stringify(s.headers).includes(SERVICE)), 'the service key never goes to the auth lookup');
  assert.ok(!toDb.some((s) => s.body.includes(AI_KEY)));

  modelMode = 'down';
  const down = await send({ conversationId: CONV, message: 'Again' });
  assert.equal(down.status, 502);
  const downBody = await down.text();
  assert.ok(downBody.includes('"providerCode":"unavailable"') && downBody.includes('msg-user-1'));
  assert.ok(!downBody.includes(AI_KEY), 'the provider\'s own error text never reaches the browser');

  const everything = logs.join('\n');
  assert.ok(everything.includes('"event":"request"'));
  for (const secret of [SERVICE, AI_KEY, TOKEN, 'How do I castle?']) assert.ok(!everything.includes(secret), `logs must not contain ${secret.slice(0, 8)}…`);
});
