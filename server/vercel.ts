/**
 * Vercel adapter: runs the same request handler as server/index.ts under a
 * Vercel Function (Node.js runtime, `(req, res)` signature).
 *
 * Configuration comes from the project's environment variables (never from the
 * repository): SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY and,
 * optionally, AI_PROVIDER, AI_API_KEY, AI_MODEL. If Supabase settings are
 * missing every call answers 503 "not set up" and says nothing else.
 *
 * `scripts/build-api.cjs` bundles this file into api/*.js, so the deployed
 * functions need no installed packages.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { loadConfig } from './config.ts';
import { createDatabase } from './database.ts';
import { createHandler } from './handler.ts';
import type { HttpRequest } from './handler.ts';
import { createLiveProvider } from './providers.ts';
import { REQUEST_BUDGET_MS } from './budget.ts';

type Handle = ReturnType<typeof createHandler>;

let cached: Handle | null | undefined;

function getHandle(): Handle | null {
  if (cached !== undefined) return cached;
  const config = loadConfig(process.env);
  for (const p of config.problems) console.warn(`[config] ${p}`);
  if (!config.supabase) {
    cached = null;
    return cached;
  }
  cached = createHandler({
    config,
    db: createDatabase(config.supabase),
    provider: config.provider ? createLiveProvider(config.provider) : null,
    // One time budget per request, below the platform's function limit (see server/budget.ts).
    budgetMs: REQUEST_BUDGET_MS,
    log: (line) => console.log(JSON.stringify(line)),
  });
  return cached;
}

const MAX_BODY_BYTES = 16 * 1024;
/** A request body is a few kB; a client that has not finished sending it by now is stalled, and its time counts against the budget. */
export const BODY_READ_TIMEOUT_MS = 10_000;

async function readBody(req: IncomingMessage): Promise<unknown> {
  if (req.method !== 'POST') return undefined;
  const pre = (req as IncomingMessage & { body?: unknown }).body;
  if (pre !== undefined && pre !== null && typeof pre === 'object') return pre;
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > MAX_BODY_BYTES) throw Object.assign(new Error('too large'), { status: 413 });
    chunks.push(c as Buffer);
  }
  if (!chunks.length) return undefined;
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw Object.assign(new Error('bad json'), { status: 400 });
  }
}

function send(res: ServerResponse, status: number, headers: Record<string, string>, body: unknown): void {
  res.writeHead(status, headers);
  res.end(body === undefined ? undefined : JSON.stringify(body));
}

/** readBody with a deadline. On expiry the person gets a 408 and the stalled connection is closed. */
export async function readBodyWithin(req: IncomingMessage, ms: number): Promise<unknown> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error('body too slow'), { status: 408 })), ms);
  });
  try {
    return await Promise.race([readBody(req), deadline]);
  } finally {
    clearTimeout(timer);
  }
}

export default async function vercelHandler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const startedAt = Date.now();
  const json = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };
  const handle = getHandle();
  if (!handle) {
    send(res, 503, json, { error: { code: 'unexpected', message: 'Nexora’s server is not set up yet.' } });
    return;
  }
  const controller = new AbortController();
  res.on('close', () => {
    if (!res.writableFinished) controller.abort();
  });
  let body: unknown;
  try {
    if (req.method === 'POST' && !/^application\/json\b/i.test(req.headers['content-type'] ?? '')) {
      send(res, 415, json, { error: { code: 'invalid', message: 'Send JSON with content-type: application/json.' } });
      return;
    }
    body = await readBodyWithin(req, BODY_READ_TIMEOUT_MS);
  } catch (e) {
    const code = (e as { status?: number }).status;
    const status = code === 413 || code === 408 ? code : 400;
    if (status === 408) res.once('finish', () => req.destroy());
    const message = status === 413 ? 'That request is too large.' : status === 408 ? 'The request took too long to arrive. Try again.' : 'The request was not valid JSON.';
    send(res, status, status === 408 ? { ...json, connection: 'close' } : json, { error: { code: 'invalid', message } });
    return;
  }
  const headers: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(req.headers)) headers[k] = Array.isArray(v) ? v.join(', ') : v;
  const request: HttpRequest = { method: req.method ?? 'GET', path: new URL(req.url ?? '/', 'http://localhost').pathname, headers, body, signal: controller.signal, startedAt };
  const out = await handle(request);
  if (!res.headersSent && !res.destroyed) send(res, out.status, out.headers, out.body);
}
