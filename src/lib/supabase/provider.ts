/**
 * The browser's view of the chat server's model provider. The browser never
 * calls a model: sendMessage goes to this site's /api/chat/* routes. This only
 * describes what the server says it has, so the interface can be honest.
 *
 *   configured  -> kind 'live'
 *   not set up  -> kind 'unconfigured' (chats say so and writing is disabled)
 *   unknown (the health check failed) -> 'live': a send will fail with a
 *     readable error and a retry, instead of the chat being disabled for good.
 */
import type { ChatProvider } from '../provider.ts';
import { ProviderError } from '../provider.ts';

export function createServerProvider(kind: 'live' | 'unconfigured'): ChatProvider {
  return {
    id: kind === 'live' ? 'server' : 'server-unconfigured',
    label: kind === 'live' ? 'Nexora server' : 'No model configured',
    kind,
    async complete() {
      // Never reached: the browser does not call models.
      throw new ProviderError('unavailable', 'Replies are produced by the Nexora server, not the browser.');
    },
  };
}

/** Asks GET {apiBase}/health. Never throws. */
export async function probeServerProvider(opts: { apiBase?: string; fetch?: typeof fetch; timeoutMs?: number } = {}): Promise<'live' | 'unconfigured'> {
  const f = opts.fetch ?? ((...a: Parameters<typeof fetch>) => globalThis.fetch(...a));
  const base = (opts.apiBase ?? '/api').replace(/\/+$/, '');
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), opts.timeoutMs ?? 5000);
  try {
    const res = await f(`${base}/health`, { signal: ctl.signal, credentials: 'omit', cache: 'no-store' });
    if (!res.ok) return 'live';
    const body = (await res.json()) as { provider?: { configured?: unknown } };
    return body && body.provider && body.provider.configured === false ? 'unconfigured' : 'live';
  } catch {
    return 'live';
  } finally {
    clearTimeout(timer);
  }
}
