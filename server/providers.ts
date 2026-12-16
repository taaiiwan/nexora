/**
 * Live model providers. Each adapter turns a ChatRequest into one HTTP call and
 * the answer into a ChatReply, or throws a ProviderError. Credentials are used
 * here and never appear in a thrown message, a log line or a response.
 *
 * Two adapters, chosen once by configuration (AI_PROVIDER):
 *  - "anthropic": the Messages API.
 *  - "openai-compatible": a Chat Completions endpoint (also local servers).
 * There is no routing or fallback between providers; that is out of scope.
 */
import { ProviderError } from '../src/lib/provider.ts';
import type { ChatProvider, ChatReply, ChatRequest, ChatTurn } from '../src/lib/provider.ts';
import type { LiveProviderConfig } from './config.ts';

type Fetch = typeof fetch;

/** History plus the new message as alternating turns starting with the person; neighbours of one role are merged. */
export function normaliseTurns(history: readonly ChatTurn[], message: string): ChatTurn[] {
  const out: ChatTurn[] = [];
  for (const t of [...history, { role: 'user' as const, content: message }]) {
    const text = t.content.trim();
    if (!text) continue;
    const prev = out[out.length - 1];
    if (prev && prev.role === t.role) prev.content += `\n\n${text}`;
    else out.push({ role: t.role, content: text });
  }
  while (out.length > 0 && out[0].role !== 'user') out.shift();
  return out;
}

/** What a person is told. Provider detail stays in the server log. */
const MESSAGES = {
  rate_limited: 'The model provider is busy right now. Try again in a little while.',
  timeout: 'The model took too long to answer. Try again.',
  bad_response: 'The model didn’t give a usable answer. Try again, or ask in a different way.',
  unavailable: 'The model provider can’t be reached right now. Try again in a little while.',
  aborted: 'The reply was stopped.',
} as const;

const fail = (code: keyof typeof MESSAGES): ProviderError => new ProviderError(code, MESSAGES[code]);

function fromStatus(status: number): ProviderError {
  if (status === 429) return fail('rate_limited');
  if (status === 408 || status === 504) return fail('timeout');
  // 401 and 403 mean the server's own credentials were refused: an operator problem, not the person's.
  if (status === 401 || status === 403 || status >= 500) return fail('unavailable');
  return fail('bad_response');
}

interface Call {
  url: string;
  headers: Record<string, string>;
  body: unknown;
  /** Pulls the reply text out of the parsed response body. */
  read: (json: unknown) => string;
}

function anthropicCall(cfg: LiveProviderConfig, req: ChatRequest): Call {
  return {
    url: `${cfg.baseUrl}/v1/messages`,
    headers: { 'x-api-key': cfg.apiKey, 'anthropic-version': '2023-06-01' },
    body: { model: cfg.model, max_tokens: cfg.maxTokens, system: req.system, messages: normaliseTurns(req.history, req.message) },
    read: (json) => {
      const blocks = (json as { content?: unknown }).content;
      if (!Array.isArray(blocks)) return '';
      return blocks
        .map((b) => (b && typeof b === 'object' && (b as { type?: unknown }).type === 'text' && typeof (b as { text?: unknown }).text === 'string' ? (b as { text: string }).text : ''))
        .join('');
    },
  };
}

function openAiCall(cfg: LiveProviderConfig, req: ChatRequest): Call {
  return {
    url: `${cfg.baseUrl}/chat/completions`,
    headers: { authorization: `Bearer ${cfg.apiKey}` },
    body: { model: cfg.model, max_tokens: cfg.maxTokens, messages: [{ role: 'system', content: req.system }, ...normaliseTurns(req.history, req.message)] },
    read: (json) => {
      const choice = (json as { choices?: unknown }).choices;
      const first = Array.isArray(choice) ? (choice[0] as { message?: { content?: unknown } } | undefined) : undefined;
      return typeof first?.message?.content === 'string' ? first.message.content : '';
    },
  };
}

export function createLiveProvider(cfg: LiveProviderConfig, fetchImpl: Fetch = fetch): ChatProvider {
  return {
    id: cfg.kind,
    label: 'Live model',
    kind: 'live',
    async complete(req: ChatRequest): Promise<ChatReply> {
      if (req.signal?.aborted) throw fail('aborted');
      const call = cfg.kind === 'anthropic' ? anthropicCall(cfg, req) : openAiCall(cfg, req);

      const controller = new AbortController();
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, cfg.timeoutMs);
      const onCallerAbort = () => controller.abort();
      req.signal?.addEventListener('abort', onCallerAbort, { once: true });

      try {
        let res: Response;
        try {
          res = await fetchImpl(call.url, {
            method: 'POST',
            headers: { 'content-type': 'application/json', accept: 'application/json', ...call.headers },
            body: JSON.stringify(call.body),
            signal: controller.signal,
            redirect: 'error',
          });
        } catch {
          if (timedOut) throw fail('timeout');
          if (req.signal?.aborted) throw fail('aborted');
          throw fail('unavailable');
        }
        if (!res.ok) {
          // Drain the body so the connection can be reused; never read it into a message.
          await res.arrayBuffer().catch(() => undefined);
          throw fromStatus(res.status);
        }
        let json: unknown;
        try {
          json = await res.json();
        } catch {
          if (timedOut) throw fail('timeout');
          if (req.signal?.aborted) throw fail('aborted');
          throw fail('bad_response');
        }
        const text = call.read(json).trim();
        if (!text) throw fail('bad_response');
        return { text };
      } finally {
        clearTimeout(timer);
        req.signal?.removeEventListener('abort', onCallerAbort);
      }
    },
  };
}
