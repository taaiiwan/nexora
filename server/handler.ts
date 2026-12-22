/**
 * The chat API, independent of any web framework: a function from a request
 * description to a response description. index.ts runs it under node:http; the
 * same function can sit behind a serverless or edge adapter.
 *
 *   GET  /api/health        is the server up, is a model provider configured
 *   POST /api/chat/send     { conversationId, message }  stores the message, asks the model, stores the reply
 *   POST /api/chat/retry    { conversationId }           asks the model again for a message that has no reply
 *   POST /api/account/delete                             deletes the signed-in person's account and everything in it
 *
 * The browser sends only its session token. Everything else (who the person is,
 * whether they may write to this conversation, the rate limit, the Nexoran's
 * private instructions) is decided here and in the database functions, never
 * taken from the request.
 */
import { buildSystemPrompt, trimHistory } from '../src/lib/prompt.ts';
import type { PromptConfig } from '../src/lib/prompt.ts';
import { PROVIDER_SETUP_HELP, ProviderError } from '../src/lib/provider.ts';
import type { ChatProvider, ChatTurn } from '../src/lib/provider.ts';
import { ServerError, isUuid } from './database.ts';
import { DB_CALL_TIMEOUT_MS, MIN_MODEL_WAIT_MS, POST_MODEL_DB_CALLS, createBudget } from './budget.ts';
import type { Budget } from './budget.ts';
import type { Database } from './database.ts';
import type { ServerConfig } from './config.ts';

export interface HttpRequest {
  method: string;
  /** Path only, no query string. */
  path: string;
  /** Header names in lower case. */
  headers: Record<string, string | undefined>;
  /** Parsed JSON, or undefined when the request had no body. */
  body: unknown;
  /** Fires when the browser goes away, so a model call can be cancelled. */
  signal?: AbortSignal;
  /** When the request began (ms, same clock as HandlerDeps.now). Default: when handle() is called. Counts against the budget. */
  startedAt?: number;
}

export interface HttpResponse {
  status: number;
  headers: Record<string, string>;
  body: unknown;
}

export interface HandlerDeps {
  config: Pick<ServerConfig, 'allowedOrigin'>;
  db: Database;
  /** null: no model provider is configured. */
  provider: ChatProvider | null;
  /** Receives one line per request. Never given message text, tokens or keys. */
  log?: (line: Record<string, unknown>) => void;
  /**
   * The most time one request may take in total. Every database call and the model call then get only
   * what is left (see server/budget.ts). Unset: each call keeps its own limit, as on a long-running server.
   */
  budgetMs?: number;
  /** Clock for the budget, in ms. Tests pass a fake one. */
  now?: () => number;
}

export const MAX_MESSAGE_CHARS = 4000;
/** The database refuses longer messages; a long model answer is cut here instead of failing after the model was paid for. */
export const MAX_REPLY_CHARS = 20_000;

interface ChatContext {
  config: PromptConfig;
  history: ChatTurn[];
  message: string;
}

const BASE_HEADERS: Record<string, string> = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
};

export function createHandler(deps: HandlerDeps): (req: HttpRequest) => Promise<HttpResponse> {
  const corsHeaders = (req: HttpRequest): Record<string, string> => {
    const origin = req.headers.origin;
    if (!deps.config.allowedOrigin || origin !== deps.config.allowedOrigin) return {};
    return { 'access-control-allow-origin': deps.config.allowedOrigin, vary: 'Origin' };
  };

  const respond = (req: HttpRequest, status: number, body: unknown, extra: Record<string, string> = {}): HttpResponse => ({
    status,
    headers: { ...BASE_HEADERS, ...corsHeaders(req), ...extra },
    body,
  });

  const errorResponse = (req: HttpRequest, err: ServerError): HttpResponse => {
    const headers: Record<string, string> = {};
    if (err.retryAfterSeconds) headers['retry-after'] = String(err.retryAfterSeconds);
    return respond(
      req,
      err.status,
      {
        error: {
          code: err.code,
          message: err.message,
          ...(err.providerCode ? { providerCode: err.providerCode } : {}),
          ...(err.retryAfterSeconds ? { retryAfterSeconds: err.retryAfterSeconds } : {}),
          ...(err.userMessageId ? { userMessageId: err.userMessageId } : {}),
        },
      },
      headers,
    );
  };

  function bearer(req: HttpRequest): string {
    const m = /^Bearer\s+([A-Za-z0-9._~+/=-]{10,4096})$/.exec(req.headers.authorization ?? '');
    if (!m) throw new ServerError(401, 'unauthenticated', 'Please sign in to continue.');
    return m[1];
  }

  function conversationIdOf(body: unknown): string {
    const id = body && typeof body === 'object' ? (body as { conversationId?: unknown }).conversationId : undefined;
    if (!isUuid(id)) throw new ServerError(400, 'invalid', 'That conversation isn’t valid.');
    return id;
  }

  function messageOf(body: unknown): string {
    const m = (body as { message?: unknown }).message;
    if (typeof m !== 'string') throw new ServerError(400, 'invalid', 'Write a message first.');
    const text = m.trim();
    if (!text) throw new ServerError(400, 'invalid', 'Write a message first.');
    if (text.length > MAX_MESSAGE_CHARS) throw new ServerError(400, 'invalid', 'That message is too long. The limit is 4,000 characters.');
    return text;
  }

  /**
   * Options for the next database call: its own limit, or less when the request's budget is nearly spent.
   * With no budget there is nothing to add. With no time left the request stops here, before another call starts.
   */
  function dbCall(budget: Budget | null, userMessageId?: string): { timeoutMs?: number } {
    if (!budget) return {};
    const ms = Math.min(DB_CALL_TIMEOUT_MS, budget.remaining());
    if (ms <= 0) throw new ServerError(504, 'unavailable', 'This is taking longer than expected. Try again in a moment.', { userMessageId });
    return { timeoutMs: ms };
  }

  /** Builds the prompt from the stored context, asks the provider, stores the reply. */
  async function reply(userId: string, conversationId: string, signal: AbortSignal | undefined, budget: Budget | null, userMessageId?: string): Promise<{ assistantMessageId: string; reply: string }> {
    const provider = deps.provider;
    if (!provider) throw new ServerError(503, 'provider', PROVIDER_SETUP_HELP, { providerCode: 'not_configured', userMessageId });
    const ctx = await deps.db.rpc<ChatContext>('server_chat_context', { p_user_id: userId, p_conversation_id: conversationId }, dbCall(budget, userMessageId));
    // The model may use what is left, minus what recording the reply will need. Too little left: do not start it.
    let maxWaitMs: number | undefined;
    if (budget) {
      maxWaitMs = budget.remaining() - POST_MODEL_DB_CALLS * DB_CALL_TIMEOUT_MS;
      if (maxWaitMs < MIN_MODEL_WAIT_MS) {
        deps.log?.({ event: 'provider_error', providerCode: 'timeout', reason: 'budget_spent_before_model' });
        throw new ServerError(504, 'provider', 'The model took too long to answer. Try again.', { providerCode: 'timeout', userMessageId });
      }
    }
    let text: string;
    try {
      const out = await provider.complete({
        system: buildSystemPrompt(ctx.config),
        history: trimHistory(ctx.history ?? []),
        message: ctx.message,
        signal,
        ...(maxWaitMs !== undefined ? { maxWaitMs } : {}),
      });
      text = out.text.trim().slice(0, MAX_REPLY_CHARS).trim();
    } catch (err) {
      if (err instanceof ProviderError) {
        // For the operator: the provider's HTTP status tells "out of credits" (402) from "provider down" (5xx). No text, no keys.
        deps.log?.({ event: 'provider_error', providerCode: err.code, upstreamStatus: err.upstreamStatus });
        const status = err.code === 'timeout' ? 504 : err.code === 'aborted' ? 499 : 502;
        throw new ServerError(status, 'provider', err.message, { providerCode: err.code, userMessageId });
      }
      throw new ServerError(502, 'provider', 'The model didn’t give a usable answer. Try again.', { providerCode: 'bad_response', userMessageId });
    }
    if (!text) throw new ServerError(502, 'provider', 'The model didn’t give a usable answer. Try again.', { providerCode: 'bad_response', userMessageId });
    const assistantMessageId = await deps.db.rpc<string>('server_record_reply', { p_user_id: userId, p_conversation_id: conversationId, p_content: text, p_demo: false }, dbCall(budget, userMessageId));
    return { assistantMessageId, reply: text };
  }

  async function route(req: HttpRequest, budget: Budget | null): Promise<HttpResponse> {
    if (req.method === 'OPTIONS') {
      const cors = corsHeaders(req);
      if (!Object.keys(cors).length) return respond(req, 403, { error: { code: 'forbidden', message: 'This origin is not allowed.' } });
      return {
        status: 204,
        headers: { ...cors, 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': 'authorization, content-type', 'access-control-max-age': '600' },
        body: undefined,
      };
    }

    if (req.path === '/api/health') {
      if (req.method !== 'GET') return respond(req, 405, { error: { code: 'invalid', message: 'Use GET.' } }, { allow: 'GET' });
      return respond(req, 200, { ok: true, provider: deps.provider ? { configured: true, kind: deps.provider.kind } : { configured: false } });
    }

    if (req.path === '/api/chat/send' || req.path === '/api/chat/retry') {
      if (req.method !== 'POST') return respond(req, 405, { error: { code: 'invalid', message: 'Use POST.' } }, { allow: 'POST' });
      const token = bearer(req);
      if (!req.body || typeof req.body !== 'object') throw new ServerError(400, 'invalid', 'The request must be a JSON object.');
      const conversationId = conversationIdOf(req.body);
      const message = req.path === '/api/chat/send' ? messageOf(req.body) : '';

      const userId = await deps.db.verifyUser(token, dbCall(budget));
      // Without a provider nothing can be answered, so do not store a message that will never get a reply.
      if (!deps.provider) throw new ServerError(503, 'provider', PROVIDER_SETUP_HELP, { providerCode: 'not_configured' });

      let userMessageId: string | undefined;
      if (req.path === '/api/chat/send') {
        userMessageId = await deps.db.rpc<string>('server_store_user_message', { p_user_id: userId, p_conversation_id: conversationId, p_content: message }, dbCall(budget));
      }
      const done = await reply(userId, conversationId, req.signal, budget, userMessageId);
      return respond(req, 200, { userMessageId: userMessageId ?? null, assistantMessageId: done.assistantMessageId, reply: done.reply });
    }

    if (req.path === '/api/account/delete') {
      if (req.method !== 'POST') return respond(req, 405, { error: { code: 'invalid', message: 'Use POST.' } }, { allow: 'POST' });
      const token = bearer(req);
      // The person is identified by their verified token only. The request body is ignored.
      const userId = await deps.db.verifyUser(token, dbCall(budget));
      await deps.db.deleteUser(userId, dbCall(budget));
      return respond(req, 200, { deleted: true });
    }

    return respond(req, 404, { error: { code: 'not_found', message: 'There is nothing here.' } });
  }

  return async function handle(req: HttpRequest): Promise<HttpResponse> {
    const t0 = Date.now();
    const clock = deps.now ?? Date.now;
    const budget = deps.budgetMs !== undefined ? createBudget(deps.budgetMs, clock, req.startedAt) : null;
    let res: HttpResponse;
    try {
      res = await route(req, budget);
    } catch (err) {
      if (err instanceof ServerError) res = errorResponse(req, err);
      else res = errorResponse(req, new ServerError(500, 'unexpected', 'Something went wrong on our side. Try again.'));
    }
    const code = res.body && typeof res.body === 'object' && 'error' in res.body ? ((res.body as { error: { code?: string; providerCode?: string } }).error) : undefined;
    deps.log?.({ event: 'request', method: req.method, path: req.path, status: res.status, code: code?.code, providerCode: code?.providerCode, ms: Date.now() - t0 });
    return res;
  };
}
