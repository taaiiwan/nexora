/**
 * The two chat providers the browser build contains. Neither calls a model.
 *
 * - `createDemoProvider`: a development stand-in. Its replies come from a
 *   template and say so. They are never presented as AI output.
 * - `createUnconfiguredProvider`: what an install without a model provider uses.
 *   It answers with setup guidance (an error), never an invented reply.
 *
 * Real model calls belong on a server (server/); see src/lib/provider.ts.
 */
import { PROVIDER_SETUP_HELP, ProviderError } from '../provider.ts';
import type { ChatProvider, ChatReply, ChatRequest } from '../provider.ts';

export interface DemoProviderOptions {
  /** Artificial delay before the reply, in ms, to exercise loading states. Default 700. */
  delayMs?: number;
}

const wait = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new ProviderError('aborted', 'Cancelled.'));
    const t = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(t);
      reject(new ProviderError('aborted', 'Cancelled.'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });

/** Typing `/simulate-error` makes the demo provider fail, so the error and retry states can be seen. */
export const SIMULATE_ERROR = '/simulate-error';

export function demoReplyText(message: string): string {
  const quoted = message.length > 90 ? `${message.slice(0, 87).trimEnd()}…` : message;
  return [
    'This is a demo reply, written from a template, not by an AI model.',
    `Your message was: “${quoted}”`,
    'Once a model provider is connected on the server, replies here are written for real, following this Nexoran’s role, tone and rules.',
  ].join('\n\n');
}

export function createDemoProvider(options: DemoProviderOptions = {}): ChatProvider {
  const delay = options.delayMs ?? 700;
  return {
    id: 'demo',
    label: 'Demo replies',
    kind: 'demo',
    async complete(req: ChatRequest): Promise<ChatReply> {
      await wait(delay, req.signal);
      if (req.message.trim().toLowerCase().startsWith(SIMULATE_ERROR)) {
        throw new ProviderError('unavailable', 'The demo provider was asked to fail (you typed /simulate-error). This is how a provider error looks.');
      }
      const text = demoReplyText(req.message.trim());
      if (req.onPartial) {
        // Stream in a few chunks so the streaming state can be seen.
        const words = text.split(/(\s+)/);
        const step = Math.max(1, Math.ceil(words.length / 6));
        for (let i = step; i < words.length; i += step) {
          req.onPartial(words.slice(0, i).join(''));
          await wait(delay > 0 ? 20 : 0, req.signal);
        }
      }
      return { text };
    },
  };
}

export function createUnconfiguredProvider(): ChatProvider {
  return {
    id: 'unconfigured',
    label: 'No model provider connected',
    kind: 'unconfigured',
    complete(): Promise<ChatReply> {
      return Promise.reject(new ProviderError('not_configured', PROVIDER_SETUP_HELP));
    },
  };
}
