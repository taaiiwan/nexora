/**
 * The chat provider contract: the one place a model is called.
 *
 * Rules that every implementation and every caller must keep:
 *  - A real model is only ever called from a server (see server/ and
 *    docs/ARCHITECTURE.md). Provider credentials never reach the browser, so
 *    the browser build contains only the `demo` and `unconfigured` providers.
 *  - `demo` replies are development stand-ins written by templates, not by an
 *    AI model. They are always labelled as such (Message.demo = true and a
 *    visible "Demo reply" label). Nothing may present them as real AI.
 *  - When no provider is configured the honest answer is `not_configured`,
 *    with setup guidance, never an invented reply.
 */

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface ChatRequest {
  /** Platform rules plus the Nexoran's configuration, built by buildSystemPrompt(). */
  system: string;
  /** Earlier turns, oldest first, already trimmed to the history window. */
  history: ChatTurn[];
  /** The new user message. */
  message: string;
  signal?: AbortSignal;
  /**
   * The most time this call may take, when the caller has less left than the provider's own limit.
   * The shorter of the two applies. Zero or less means "no time left": the call fails as a timeout.
   */
  maxWaitMs?: number;
  /** Called with the reply so far while it is being produced (streaming). Optional. */
  onPartial?: (textSoFar: string) => void;
}

export interface ChatReply {
  text: string;
}

export type ProviderErrorCode =
  /** No provider is set up. Show setup guidance. */
  | 'not_configured'
  | 'rate_limited'
  | 'timeout'
  /** The provider answered with something unusable (empty, malformed, blocked). */
  | 'bad_response'
  /** Network failure or a 5xx from the provider. */
  | 'unavailable'
  /** The caller cancelled. Not an error to show. */
  | 'aborted';

export class ProviderError extends Error {
  readonly code: ProviderErrorCode;
  /**
   * The HTTP status the provider answered with, when there was one. For the server log only
   * (it tells an operator "out of credits" from "provider down"); it is never shown to people.
   */
  readonly upstreamStatus?: number;
  constructor(code: ProviderErrorCode, message: string, upstreamStatus?: number) {
    super(message);
    this.name = 'ProviderError';
    this.code = code;
    if (upstreamStatus !== undefined) this.upstreamStatus = upstreamStatus;
  }
}

export interface ChatProvider {
  readonly id: string;
  /** Shown to people, e.g. "Demo replies". */
  readonly label: string;
  readonly kind: 'demo' | 'live' | 'unconfigured';
  /** Resolves with the reply, or rejects with a ProviderError. Never resolves with an empty string. */
  complete(req: ChatRequest): Promise<ChatReply>;
}

/** Plain-language setup guidance shown when kind === 'unconfigured'. */
export const PROVIDER_SETUP_HELP =
  'Real replies need a model provider, which is set up on the server. Add AI_PROVIDER, AI_API_KEY and AI_MODEL to the server environment (see .env.example), then restart. Until then Nexora cannot answer, and it will not pretend to.';
