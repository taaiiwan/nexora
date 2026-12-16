/**
 * Starts the chat API under node:http.
 *
 *   node --experimental-strip-types server/index.ts        (reads the environment; see .env.example)
 *
 * It refuses to start without Supabase settings, and starts without a model
 * provider (chat then answers "not configured" and never invents a reply).
 */
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { pathToFileURL } from 'node:url';
import { loadConfig } from './config.ts';
import { createDatabase } from './database.ts';
import { createHandler } from './handler.ts';
import type { HttpRequest } from './handler.ts';
import { createLiveProvider } from './providers.ts';

const MAX_BODY_BYTES = 16 * 1024;
/** Past this much unread upload the connection is cut instead of drained. */
const MAX_DRAIN_BYTES = 1024 * 1024;

class BodyError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function readJson(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    if (req.method !== 'POST') {
      resolve(undefined);
      return;
    }
    if (!/^application\/json\b/i.test(req.headers['content-type'] ?? '')) {
      reject(new BodyError(415, 'Send JSON with content-type: application/json.'));
      return;
    }
    const chunks: Buffer[] = [];
    let size = 0;
    let tooLarge = false;
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY_BYTES) {
        // Answer 413 now, throw the rest of the upload away, and cut the connection if it keeps coming.
        if (!tooLarge) reject(new BodyError(413, 'That request is too large.'));
        tooLarge = true;
        chunks.length = 0;
        if (size > MAX_DRAIN_BYTES) req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (tooLarge) return;
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : undefined);
      } catch {
        reject(new BodyError(400, 'The request was not valid JSON.'));
      }
    });
    req.on('error', () => reject(new BodyError(400, 'The request could not be read.')));
  });
}

export function startServer(env: Record<string, string | undefined> = process.env): ReturnType<typeof createServer> {
  const config = loadConfig(env);
  for (const p of config.problems) console.warn(`[config] ${p}`);
  if (!config.supabase) {
    console.error('[config] The server cannot start without Supabase settings. See .env.example.');
    process.exit(1);
  }
  const provider = config.provider ? createLiveProvider(config.provider) : null;
  console.log(provider ? `[config] model provider: ${config.provider?.kind}` : '[config] no model provider configured: chat will answer "not configured"');

  const handle = createHandler({
    config,
    db: createDatabase(config.supabase),
    provider,
    log: (line) => console.log(JSON.stringify(line)),
  });

  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const controller = new AbortController();
    res.on('close', () => {
      if (!res.writableFinished) controller.abort();
    });
    void (async () => {
      let status = 500;
      let headers: Record<string, string> = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };
      let body: unknown = { error: { code: 'unexpected', message: 'Something went wrong on our side. Try again.' } };
      try {
        const parsed = await readJson(req);
        const headerMap: Record<string, string | undefined> = {};
        for (const [k, v] of Object.entries(req.headers)) headerMap[k] = Array.isArray(v) ? v.join(', ') : v;
        const request: HttpRequest = { method: req.method ?? 'GET', path: new URL(req.url ?? '/', 'http://localhost').pathname, headers: headerMap, body: parsed, signal: controller.signal };
        const out = await handle(request);
        ({ status, headers, body } = out);
      } catch (err) {
        if (err instanceof BodyError) {
          status = err.status;
          body = { error: { code: 'invalid', message: err.message } };
          if (err.status === 413) headers = { ...headers, connection: 'close' };
        }
      }
      if (!res.headersSent && !res.destroyed) {
        res.writeHead(status, headers);
        res.end(body === undefined ? undefined : JSON.stringify(body));
      }
    })();
  });
  server.headersTimeout = 15_000;
  server.requestTimeout = 150_000;
  server.listen(config.port, () => console.log(`[server] listening on port ${config.port}`));
  const stop = () => server.close(() => process.exit(0));
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) startServer();
