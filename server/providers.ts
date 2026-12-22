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
import type { ChatProvider, ChatReply, ChatRequest, ChatTurn, ProviderErrorCode } from '../src/lib/provider.ts';
import type { LiveProviderConfig } from './config.ts';
import { ERROR_BODY_CAP_BYTES, readBounded } from './bounded-body.ts';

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
  // The server's own account or credentials were refused (out of credits, key not accepted). Nothing the person can fix.
  service_paused: 'Replies are paused on our side right now. Please try again later.',
  // The provider refused this particular message (moderation). The person can change it.
  blocked: 'The model couldn’t answer that message. Try rewording it.',
} as const;

type MessageKey = keyof typeof MESSAGES;

/** The ProviderErrorCode each message travels under. Two of them reuse an existing code, so the contract is unchanged. */
const CODE_OF: Record<MessageKey, ProviderErrorCode> = {
  rate_limited: 'rate_limited',
  timeout: 'timeout',
  bad_response: 'bad_response',
  unavailable: 'unavailable',
  aborted: 'aborted',
  service_paused: 'unavailable',
  blocked: 'bad_response',
};

const fail = (key: MessageKey, upstreamStatus?: number): ProviderError => new ProviderError(CODE_OF[key], MESSAGES[key], upstreamStatus);

/** Which provider's error conventions apply. Chosen from the configuration alone; there is no extra setting. */
export type ProviderFlavour = 'anthropic' | 'openrouter' | 'generic';

export function providerFlavour(cfg: Pick<LiveProviderConfig, 'kind' | 'baseUrl'>): ProviderFlavour {
  if (cfg.kind === 'anthropic') return 'anthropic';
  try {
    const host = new URL(cfg.baseUrl).hostname.toLowerCase();
    if (host === 'openrouter.ai' || host.endsWith('.openrouter.ai')) return 'openrouter';
  } catch {
    /* an unparseable base URL is not OpenRouter */
  }
  return 'generic';
}

/**
 * A 403 can mean two different things, and only OpenRouter uses it for both: it answers 403 when the
 * key lacks permission and when it moderated the person's message; only the second carries
 * `error.metadata.reasons` or `flagged_input`. Anthropic and OpenAI-style servers never use that shape,
 * so for them a 403 is always a refusal of our own account or region. The body is read for that one
 * question only, and nothing from it is ever copied into a message or a log line.
 */
function isContentBlock(body: string): boolean {
  try {
    const meta = (JSON.parse(body) as { error?: { metadata?: unknown } }).error?.metadata;
    if (!meta || typeof meta !== 'object') return false;
    const m = meta as { reasons?: unknown; flagged_input?: unknown };
    const filled = (v: unknown): boolean => typeof v === 'string' && v.trim() !== '';
    // Empty markers ([] or '') say nothing was flagged, so they are not a moderation answer.
    return (Array.isArray(m.reasons) && m.reasons.some(filled)) || filled(m.flagged_input);
  } catch {
    return false;
  }
}

/** Only an OpenRouter 403 needs its body; for every other answer the status alone decides. */
const needsBody = (flavour: ProviderFlavour, status: number): boolean => flavour === 'openrouter' && status === 403;

function fromStatus(status: number, flavour: ProviderFlavour, body = ''): ProviderError {
  if (status === 429) return fail('rate_limited', status);
  if (status === 408 || status === 504) return fail('timeout', status);
  // 402 (out of credits) and 401 (key not accepted) are an operator problem, not the person's.
  if (status === 401 || status === 402) return fail('service_paused', status);
  if (status === 403) return fail(needsBody(flavour, status) && isContentBlock(body) ? 'blocked' : 'service_paused', status);
  if (status >= 500) return fail('unavailable', status);
  return fail('bad_response', status);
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
  const flavour = providerFlavour(cfg);
  return {
    id: cfg.kind,
    label: 'Live model',
    kind: 'live',
    async complete(req: ChatRequest): Promise<ChatReply> {
      if (req.signal?.aborted) throw fail('aborted');
      const call = cfg.kind === 'anthropic' ? anthropicCall(cfg, req) : openAiCall(cfg, req);

      // The caller may allow less time than the configured limit (the rest of the request's budget), never more.
      const waitMs = Math.min(cfg.timeoutMs, req.maxWaitMs ?? Number.POSITIVE_INFINITY);
      if (waitMs <= 0) throw fail('timeout');

      const controller = new AbortController();
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, waitMs);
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
          // At most 8 kB is ever read (the rest is cancelled). Only an OpenRouter 403 looks at it, to tell a
          // moderated message from a refused key; no text from it ever reaches a message or the log.
          const { bytes } = await readBounded(res, ERROR_BODY_CAP_BYTES);
          throw fromStatus(res.status, flavour, needsBody(flavour, res.status) ? new TextDecoder().decode(bytes) : '');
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
