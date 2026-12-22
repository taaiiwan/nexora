import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { ERROR_BODY_CAP_BYTES, readBounded } from '../server/bounded-body.ts';

const CAP = ERROR_BODY_CAP_BYTES;

interface Rig {
  base: string;
  connections: () => number;
  /** Bytes the server managed to write for /chunked-huge before the client went away. */
  sentHuge: () => number;
  stop: () => Promise<void>;
}

const HUGE_CHUNKS = 3200; // x 64 kB = 200 MB on offer

async function rig(): Promise<Rig> {
  let conns = 0;
  let sentHuge = 0;
  const sockets = new Set<import('node:net').Socket>();
  const srv = http.createServer(async (req, res) => {
    switch (req.url) {
      case '/small': {
        const b = JSON.stringify({ error: { metadata: { reasons: ['x'] } } });
        res.writeHead(403, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(b) });
        return void res.end(b);
      }
      case '/exact':
        res.writeHead(403, { 'content-length': CAP });
        return void res.end('a'.repeat(CAP));
      case '/one-over':
        res.writeHead(403, { 'content-length': CAP + 1 });
        return void res.end('a'.repeat(CAP + 1));
      case '/declared-huge': // announces 300 MB, sends a little, never finishes
        res.writeHead(403, { 'content-length': 300 * 1024 * 1024 });
        res.write('x'.repeat(1000));
        return;
      case '/chunked-huge': {
        res.writeHead(403);
        const buf = Buffer.alloc(65_536, 97);
        for (let i = 0; i < HUGE_CHUNKS && !res.destroyed; i++) {
          sentHuge += buf.length;
          if (!res.write(buf)) await new Promise((r) => res.once('drain', r).once('close', r));
        }
        return void res.end();
      }
      case '/dies': // starts a body, then the connection is cut
        res.writeHead(403);
        res.write('{"error":');
        setTimeout(() => req.socket.destroy(), 20);
        return;
      case '/stall': // starts a body and then goes quiet
        res.writeHead(403);
        res.write('{"error":');
        return;
      case '/multibyte': {
        const b = Buffer.from('é'.repeat(5000)); // 2 bytes each: the cap falls inside a character
        res.writeHead(403);
        res.write(b.subarray(0, 4000));
        res.end(b.subarray(4000));
        return;
      }
      case '/empty':
        res.writeHead(403, { 'content-length': 0 });
        return void res.end();
      default:
        res.writeHead(404);
        res.end();
    }
  });
  srv.on('connection', (s) => {
    conns++;
    sockets.add(s);
    s.on('close', () => sockets.delete(s));
  });
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  return {
    base: `http://127.0.0.1:${(srv.address() as AddressInfo).port}`,
    connections: () => conns,
    sentHuge: () => sentHuge,
    stop: async () => {
      for (const s of sockets) s.destroy();
      await new Promise<void>((r) => srv.close(() => r()));
    },
  };
}

const text = (b: Uint8Array): string => new TextDecoder().decode(b);

test('a small body is read in full and its connection is reused', async () => {
  const r = await rig();
  try {
    for (let i = 0; i < 3; i++) {
      const out = await readBounded(await fetch(`${r.base}/small`), CAP);
      assert.deepEqual([out.truncated, out.failed], [false, false]);
      assert.deepEqual(JSON.parse(text(out.bytes)), { error: { metadata: { reasons: ['x'] } } });
      await new Promise((res) => setTimeout(res, 20));
    }
    assert.equal(r.connections(), 1, 'drained bodies leave the connection reusable');
  } finally {
    await r.stop();
  }
});

test('exactly the cap is not truncated; one byte more is', async () => {
  const r = await rig();
  try {
    const exact = await readBounded(await fetch(`${r.base}/exact`), CAP);
    assert.deepEqual([exact.bytes.length, exact.truncated], [CAP, false]);
    const over = await readBounded(await fetch(`${r.base}/one-over`), CAP);
    assert.equal(over.truncated, true);
    assert.ok(over.bytes.length <= CAP);
  } finally {
    await r.stop();
  }
});

test('an empty body and a body-less response give empty bytes', async () => {
  const r = await rig();
  try {
    const empty = await readBounded(await fetch(`${r.base}/empty`), CAP);
    assert.deepEqual([empty.bytes.length, empty.truncated, empty.failed], [0, false, false]);
    const none = await readBounded(new Response(null, { status: 403 }), CAP);
    assert.deepEqual([none.bytes.length, none.truncated, none.failed], [0, false, false]);
  } finally {
    await r.stop();
  }
});

test('a declared Content-Length above the cap is not read at all', async () => {
  const r = await rig();
  try {
    const t0 = Date.now();
    const out = await readBounded(await fetch(`${r.base}/declared-huge`), CAP);
    assert.deepEqual([out.truncated, out.bytes.length], [true, 0]);
    assert.ok(Date.now() - t0 < 2000, 'returns at once instead of waiting for 300 MB that never arrives');
  } finally {
    await r.stop();
  }
});

test('a 200 MB chunked body keeps 8 kB, stops the server from sending more, and does not balloon memory', async () => {
  const r = await rig();
  try {
    global.gc?.();
    const before = process.memoryUsage().rss;
    let peak = before;
    const iv = setInterval(() => (peak = Math.max(peak, process.memoryUsage().rss)), 2);
    const out = await readBounded(await fetch(`${r.base}/chunked-huge`), CAP);
    clearInterval(iv);
    assert.deepEqual([out.truncated, out.bytes.length], [true, CAP]);
    await new Promise((res) => setTimeout(res, 100));
    assert.ok(r.sentHuge() < HUGE_CHUNKS * 65_536, `the body was cancelled (server wrote ${Math.round(r.sentHuge() / 1048576)} of 200 MB)`);
    // Reading it all would take 400 MB or more of RSS; the bound keeps growth to a few MB. The threshold is generous on purpose.
    assert.ok(peak - before < 80 * 1048576, `memory grew ${Math.round((peak - before) / 1048576)} MB`);
  } finally {
    await r.stop();
  }
});

test('a body cut off by the network is reported as failed', async () => {
  const r = await rig();
  try {
    const out = await readBounded(await fetch(`${r.base}/dies`), CAP);
    assert.equal(out.failed, true);
  } finally {
    await r.stop();
  }
});

test('an abort while the body stalls ends the read instead of hanging', async () => {
  const r = await rig();
  try {
    const ctl = new AbortController();
    const res = await fetch(`${r.base}/stall`, { signal: ctl.signal });
    setTimeout(() => ctl.abort(), 50);
    const out = await readBounded(res, CAP);
    assert.equal(out.failed, true);
  } finally {
    await r.stop();
  }
});

test('the cap can fall inside a multi-byte character without throwing; the cut text is simply cut', async () => {
  const r = await rig();
  try {
    const out = await readBounded(await fetch(`${r.base}/multibyte`), CAP);
    assert.deepEqual([out.truncated, out.bytes.length], [true, CAP]);
    assert.doesNotThrow(() => text(out.bytes));
  } finally {
    await r.stop();
  }
});

test('cancel() is called only when the body was cut short or failed', async () => {
  let cancelled = 0;
  // A stream that stays open after its chunks, like a server that has more to send.
  const stream = (chunks: Uint8Array[], close: boolean): Response =>
    new Response(
      new ReadableStream<Uint8Array>({
        start(c) {
          for (const x of chunks) c.enqueue(x);
          if (close) c.close();
        },
        cancel() {
          cancelled++;
        },
      }),
    );
  await readBounded(stream([new Uint8Array(10)], true), CAP);
  assert.equal(cancelled, 0, 'fully read: nothing to cancel');
  await readBounded(stream([new Uint8Array(CAP), new Uint8Array(5)], false), CAP);
  assert.equal(cancelled, 1, 'cut short: cancelled once');
});
