import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import type { AddressInfo } from 'node:net';

// The adapter builds its handler once, from the environment and the global fetch, on the first request.
// Both are set before it is imported. No real network is used: every outgoing call goes to `fakeNetwork`.
process.env.SUPABASE_URL = 'https://abc.supabase.co';
process.env.SUPABASE_ANON_KEY = 'anon-key-value';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-SECRET-123456';
process.env.AI_PROVIDER = 'openai-compatible';
process.env.AI_API_KEY = 'sk-test-SECRET-654321';
process.env.AI_MODEL = 'some/model';
process.env.AI_BASE_URL = 'https://llm.example.com/v1';

const USER = 'a1111111-1111-4111-8111-111111111111';
const CONV = 'c1000000-0000-4000-8000-000000000001';

interface ModelCall {
  signal: AbortSignal;
  abortedAt?: number;
  startedAt: number;
}
const modelCalls: ModelCall[] = [];
const outgoing: string[] = [];

const json = (status: number, body: unknown): Response => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const url = String(input);
  if (url.startsWith('http://127.0.0.1:')) return realFetch(input, init); // the test's own client talking to its own server
  outgoing.push(url);
  if (url.endsWith('/auth/v1/user')) return json(200, { id: USER });
  if (url.includes('/rest/v1/rpc/server_store_user_message')) return json(200, 'm-user');
  if (url.includes('/rest/v1/rpc/server_chat_context')) return json(200, { config: {}, history: [], message: 'hello' });
  if (url.endsWith('/chat/completions')) {
    // The model never answers; it only ends when the server aborts the call.
    const call: ModelCall = { signal: init!.signal!, startedAt: Date.now() };
    modelCalls.push(call);
    return new Promise<Response>((_, reject) => {
      call.signal.addEventListener('abort', () => {
        call.abortedAt = Date.now();
        reject(new DOMException('aborted', 'AbortError'));
      });
    });
  }
  throw new Error(`unexpected request to ${url}`);
}) as typeof fetch;

const { default: vercelHandler, readBodyWithin } = await import('../server/vercel.ts');

async function serve(): Promise<{ port: number; stop: () => Promise<void> }> {
  const srv = http.createServer((req, res) => void vercelHandler(req, res));
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  return {
    port: (srv.address() as AddressInfo).port,
    stop: async () => {
      srv.closeAllConnections();
      await new Promise<void>((r) => srv.close(() => r()));
    },
  };
}

const until = async (cond: () => boolean, ms = 3000): Promise<void> => {
  const end = Date.now() + ms;
  while (!cond() && Date.now() < end) await new Promise((r) => setTimeout(r, 10));
};

const requestBody = JSON.stringify({ conversationId: CONV, message: 'hello' });

test('a browser that goes away mid-reply makes the server abort the model call (disconnect -> upstream abort)', async () => {
  const s = await serve();
  try {
    const before = modelCalls.length;
    const ctl = new AbortController();
    const sent = fetch(`http://127.0.0.1:${s.port}/api/chat/send`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer header.payload.signature-0123456789' },
      body: requestBody,
      signal: ctl.signal,
    }).catch(() => undefined);
    await until(() => modelCalls.length > before);
    const call = modelCalls[before];
    assert.ok(call, 'the model call started');
    assert.equal(call.signal.aborted, false, 'still running while the browser waits');
    ctl.abort(); // the browser gives up (or the person closes the tab)
    await sent;
    await until(() => call.signal.aborted);
    assert.equal(call.signal.aborted, true, 'the upstream call was cancelled');
    assert.ok(call.abortedAt! - call.startedAt < 3000, 'promptly, not at the timeout');
  } finally {
    await s.stop();
  }
});

test('readBodyWithin gives up on a stalled body at its deadline and passes a normal one through', async () => {
  let seen: Promise<unknown> | undefined;
  const srv = http.createServer((req, res) => {
    seen = readBodyWithin(req, 150).then(
      (b) => ({ ok: b }),
      (e: { status?: number }) => ({ status: e.status }),
    );
    void seen.then((r) => {
      res.writeHead(200);
      res.end(JSON.stringify(r));
    });
  });
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  try {
    const port = (srv.address() as AddressInfo).port;
    // normal
    const ok = await fetch(`http://127.0.0.1:${port}/`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"a":1}' });
    assert.deepEqual(await ok.json(), { ok: { a: 1 } });
    // stalled
    const t0 = Date.now();
    const out = await new Promise<string>((resolve, reject) => {
      const sock = net.connect(port, '127.0.0.1');
      let data = '';
      sock.on('data', (d) => {
        data += d;
        if (data.includes('"status"')) {
          resolve(data);
          sock.destroy();
        }
      });
      sock.on('error', reject);
      sock.write('POST / HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\nContent-Length: 100\r\n\r\n{"a"');
      setTimeout(() => sock.destroy(), 2000);
    });
    assert.match(out, /"status":408/);
    assert.ok(Date.now() - t0 < 1500, 'answered at the deadline, not when the client gave up');
  } finally {
    srv.closeAllConnections();
    await new Promise<void>((r) => srv.close(() => r()));
  }
});

test('nothing secret went to a place it should not: only the Supabase and model hosts were called', () => {
  const hosts = new Set(outgoing.map((u) => new URL(u).host));
  assert.deepEqual([...hosts].sort(), ['abc.supabase.co', 'llm.example.com']);
});
